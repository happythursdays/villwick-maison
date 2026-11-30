"""Sign-in and checkout behavior (click-path model, slice B).

Continues each Journey from the cart: checkout intent, the sign-in prompt where
guests can stop, sign-up or login, then the checkout steps. A session ends at
one of these outcomes (Journey.outcome):

    browse_only           no cart
    cart_only             cart with items, never clicked Checkout (or cart emptied)
    stopped_at_signin     guest left at the sign-in prompt, or login failed
    abandoned_shipping    began checkout, left before giving shipping details
    abandoned_payment     left before giving payment details
    abandoned_review      left at the final confirmation
    ready_to_order        passed every step; orders.py (next slice) places the order

Rules from the blueprint: guests cannot check out; a guest who registers or logs
in brings the cart with them (the cart's customer is set, events before sign-in
keep no customer); returning customers may already be signed in.
"""

from __future__ import annotations

import itertools
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import numpy as np
from faker import Faker

from .browse import EventRecord, Journey, _Clock
from .sessions import Visitor, _uuid4

SIGNUP_SOURCES = {"direct", "organic", "social", "referral", "paid"}


@dataclass
class Customer:
    """One row of app.customers (auth_user_id stays empty for simulated customers)."""

    customer_id: object
    email: str
    first_name: str
    last_name: str
    mobile_number: str
    email_verified_at: datetime | None
    age_confirmed_at: datetime
    identity_verification_status: str
    verification_method: str | None
    fraud_risk_flag: bool
    signup_source: str | None
    created_at: datetime
    visitor_index: int
    data_origin: str = "synthetic"


@dataclass
class CheckoutRecord:
    """One row of app.checkout_sessions."""

    checkout_id: int
    cart_id: int
    session_id: object
    customer_id: object
    current_step: str                    # cart_review | shipping | payment | review
    status: str                          # in_progress | completed | abandoned
    started_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None


@dataclass
class CheckoutState:
    """Everything that carries over from one session to the next."""

    fake: Faker
    customers: list[Customer] = field(default_factory=list)
    by_visitor: dict[int, Customer] = field(default_factory=dict)
    checkout_ids: "itertools.count" = field(default_factory=lambda: itertools.count(1))
    aspirational: frozenset = frozenset()      # P4 products, wishlisted more often


def new_state(rng: np.random.Generator) -> CheckoutState:
    fake = Faker("en_PH")
    fake.seed_instance(int(rng.integers(2**31 - 1)))
    return CheckoutState(fake)


def _ascii(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", text.lower()) or "user"


def _make_customer(cfg, state, journey, visitor_index, when, rng) -> Customer:
    c = cfg["checkout"]
    first, last = state.fake.first_name(), state.fake.last_name()
    n = len(state.customers) + 1
    mix = c["verification_status_mix"]
    status = str(rng.choice(list(mix), p=np.array(list(mix.values())) / sum(mix.values())))
    delay = c["email_verified_delay_minutes"]
    verified = (when + timedelta(minutes=int(rng.integers(delay["min"], delay["max"] + 1)))
                if rng.random() < c["email_verified_share"] else None)
    source = journey.session.traffic_source
    customer = Customer(
        customer_id=_uuid4(rng),
        email=f"{_ascii(first)}.{_ascii(last)}.{n}@example.com",       # example.com is reserved for tests
        first_name=first,
        last_name=last,
        mobile_number="09" + str(int(rng.integers(0, 10**9))).zfill(9),
        email_verified_at=verified,
        age_confirmed_at=when,
        identity_verification_status=status,
        verification_method=c["verification_method"] if status != "unverified" else None,
        fraud_risk_flag=False,                                           # set by the order rules later
        signup_source=source if source in SIGNUP_SOURCES else None,
        created_at=when,
        visitor_index=visitor_index,
    )
    state.customers.append(customer)
    state.by_visitor[visitor_index] = customer
    return customer


def _cart_value(journey: Journey) -> float:
    return round(sum(l.quantity * l.unit_price_at_add for l in journey.cart_lines if l.removed_at is None), 2)


def _wishlist_signup(cfg, journey, session, state, rng) -> Customer | None:
    """A guest taps the wishlist heart on a product and is asked to sign up.

    Some register on the spot (the wishlist add is recorded by wishlists.py from the
    add_to_wishlist event left here); the rest close the prompt. Returns the new customer.
    """
    c = cfg["checkout"]
    views = [(i, e) for i, e in enumerate(journey.events)
             if e.event_name == "view_item" and e.product_id is not None]
    boost = cfg["behavior"]["P4_aspirational"]["guest_pick_boost"]
    chosen = None
    for i, view in views:                                      # each product view is a chance to tap the heart
        p = min(0.95, c["wishlist_guest_tap_prob"] * (boost if view.product_id in state.aspirational else 1.0))
        if rng.random() < p:
            chosen = (i, view)
            break
    if chosen is None:
        return None
    i, view = chosen
    events = journey.events
    ts = view.event_timestamp + timedelta(seconds=1)
    if i + 1 < len(events) and events[i + 1].event_timestamp < ts:
        ts = view.event_timestamp                           # keep the order of events
    prompt = EventRecord(session.session_id, session.anonymous_id, "signin_prompted", ts,
                         product_id=view.product_id, properties={"reason": "wishlist"})
    if journey.t_end is not None and ts > journey.t_end:
        journey.t_end = ts                                     # the prompt may be the last thing that happened
    if rng.random() >= c["wishlist_guest_register_prob"]:
        events.insert(i + 1, prompt)
        return None
    customer = _make_customer(cfg, state, journey, session.visitor_index, ts, rng)
    new = [prompt,
           EventRecord(session.session_id, session.anonymous_id, "sign_up", ts, customer_id=customer.customer_id,
                       properties={"method": "email", "reason": "wishlist"}),
           EventRecord(session.session_id, session.anonymous_id, "add_to_wishlist", ts, product_id=view.product_id,
                       customer_id=customer.customer_id, properties={"source": "guest_prompt"})]
    events[i + 1:i + 1] = new
    for e in events[i + 4:]:                                  # signed in for the rest of the visit
        e.customer_id = customer.customer_id
    journey.customer_id = customer.customer_id
    if journey.cart_id is not None:
        journey.cart_customer_id = customer.customer_id
    return customer


def simulate_checkout(cfg: dict, journey: Journey, visitor: Visitor, state: CheckoutState,
                      rng: np.random.Generator) -> None:
    """Continue one session from its cart. Modifies the journey in place."""
    f = cfg["funnel"]
    c = cfg["checkout"]
    session = journey.session
    known = state.by_visitor.get(session.visitor_index)
    signed_in: Customer | None = None
    if known is not None and rng.random() < c["known_customer_signed_in_share"]:
        signed_in = known
        journey.customer_id = known.customer_id
        journey.cart_customer_id = known.customer_id
        for ev in journey.events:                              # signed in for the whole visit
            ev.customer_id = known.customer_id

    registered_now = False
    if signed_in is None and known is None:
        signed_in = _wishlist_signup(cfg, journey, session, state, rng)
        registered_now = signed_in is not None

    if journey.cart_id is None:
        journey.outcome = "registered_only" if registered_now else "browse_only"
        viewed = any(e.event_name == "view_item" for e in journey.events)
        if (known is None and signed_in is None and viewed
                and rng.random() < c["register_without_cart_prob"]):
            # Someone creates an account from the header link without a cart.
            clock = _Clock(journey.t_end, cfg, rng, resume=True)
            when = clock.tick()
            customer = _make_customer(cfg, state, journey, session.visitor_index, when, rng)
            journey.customer_id = customer.customer_id
            journey.events.append(EventRecord(session.session_id, session.anonymous_id, "sign_up", when,
                                              customer_id=customer.customer_id, properties={"method": "email"}))
            journey.t_end = when
            journey.outcome = "registered_only"
        return
    if not journey.has_items or rng.random() >= f["A3_cart_to_checkout_intent"]:
        journey.outcome = "cart_only"
        return

    clock = _Clock(journey.t_end, cfg, rng, resume=True)

    def emit(name: str, **kw) -> EventRecord:
        ev = EventRecord(session.session_id, session.anonymous_id, name, clock.tick(),
                         customer_id=journey.customer_id, **kw)
        journey.events.append(ev)
        return ev

    value = _cart_value(journey)
    emit("checkout_intent", cart_id=journey.cart_id,
         properties={"cart_value": value, "is_guest": signed_in is None})

    if signed_in is None:
        emit("signin_prompted", cart_id=journey.cart_id, properties={"cart_value": value})
        if known is not None:
            if rng.random() < c["login_stop_prob"]:
                journey.outcome = "stopped_at_signin"
                journey.t_end = clock.t
                return
            journey.customer_id = known.customer_id
            emit("login", properties={"method": "email"})
            signed_in = known
        else:
            stop = f["A5_guest_stops_at_signin_prompt"]
            p_stop = min(0.95, max(0.0, stop["base"] + stop["device_adjustment"][session.device_type]))
            if rng.random() < p_stop:
                journey.outcome = "stopped_at_signin"
                journey.t_end = clock.t
                return
            ev_time = clock.tick()
            signed_in = _make_customer(cfg, state, journey, session.visitor_index, ev_time, rng)
            journey.customer_id = signed_in.customer_id
            journey.events.append(EventRecord(session.session_id, session.anonymous_id, "sign_up", ev_time,
                                              customer_id=journey.customer_id, properties={"method": "email"}))
        journey.cart_customer_id = journey.customer_id

    # Checkout steps.
    checkout_id = next(state.checkout_ids)
    record = CheckoutRecord(checkout_id, journey.cart_id, session.session_id, journey.customer_id,
                            "cart_review", "in_progress", clock.t, clock.t)
    begin = emit("begin_checkout", cart_id=journey.cart_id, checkout_id=checkout_id,
                 properties={"value": value, "currency": "PHP"})
    record.started_at = record.updated_at = begin.event_timestamp
    journey.checkout = record

    def leave(step: str, outcome: str) -> None:
        record.current_step = step
        record.status = "abandoned"
        record.updated_at = clock.t
        journey.outcome = outcome
        journey.t_end = clock.t

    passes = f["A4_step_pass"]
    ship_pass = passes["shipping"]
    if journey.has_ring:                                       # planted effect P3: the checkout record does not
        p3 = f["P3_ring_shipping"]                             # say why; the cart lines do
        ship_pass -= p3["drop"] + (p3["mobile_extra_drop"] if session.device_type == "mobile" else 0.0)
    if rng.random() >= max(0.05, ship_pass):
        clock.tick()
        return leave("shipping", "abandoned_shipping")
    emit("add_shipping_info", cart_id=journey.cart_id, checkout_id=checkout_id)

    if rng.random() >= passes["payment"]:
        clock.tick()
        return leave("payment", "abandoned_payment")
    mix = cfg["orders"]["payment_mix"]
    method = str(rng.choice(list(mix), p=np.array(list(mix.values())) / sum(mix.values())))
    emit("add_payment_info", cart_id=journey.cart_id, checkout_id=checkout_id,
         properties={"payment_method": method})
    journey.payment_method = method
    record.current_step = "review"

    clock.tick()
    if rng.random() >= passes["final_confirmation"]:
        return leave("review", "abandoned_review")
    record.status = "completed"
    record.completed_at = record.updated_at = clock.t
    journey.outcome = "ready_to_order"
    journey.t_end = clock.t


def run_checkout(cfg: dict, journeys: list[Journey], visitors: list[Visitor],
                 rng: np.random.Generator) -> CheckoutState:
    """Run the checkout model over every journey, in time order."""
    state = new_state(rng)
    for journey in journeys:
        simulate_checkout(cfg, journey, visitors[journey.session.visitor_index], state, rng)
        if journey.t_end is None:
            journey.t_end = journey.events[-1].event_timestamp
    return state
