import numpy as np
import pytest

from tests.fixtures import small_catalog
from villwick_sim.browse import browse_sessions
from villwick_sim.checkout import run_checkout
from villwick_sim.config import load_assumptions
from villwick_sim.demand import daily_demand
from villwick_sim.sessions import generate_sessions

CHECKOUT_EVENTS = ["checkout_intent", "signin_prompted", "sign_up", "login",
                   "begin_checkout", "add_shipping_info", "add_payment_info"]


@pytest.fixture(scope="module")
def cfg():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "test"
    return cfg


def run(cfg, seed=3):
    days = daily_demand(cfg, np.random.default_rng(seed))
    sessions, visitors = generate_sessions(cfg, days, np.random.default_rng(seed + 1))
    journeys = browse_sessions(cfg, small_catalog(), days, sessions, visitors, [], np.random.default_rng(seed + 2))
    state = run_checkout(cfg, journeys, visitors, np.random.default_rng(seed + 3))
    return journeys, state


@pytest.fixture(scope="module")
def result(cfg):
    return run(cfg)


def names(journey):
    return [e.event_name for e in journey.events]


def funnel_names(journey):
    """Event names without the sign-up prompt a guest gets from the wishlist heart."""
    return [e.event_name for e in journey.events
            if not (e.properties or {}).get("reason") == "wishlist"]


def test_same_seed_gives_same_result(cfg):
    cfg = dict(cfg, volume=dict(cfg["volume"], tier="dev"))
    (a, sa), (b, sb) = run(cfg), run(cfg)
    assert [j.outcome for j in a] == [j.outcome for j in b]
    assert [c.email for c in sa.customers] == [c.email for c in sb.customers]
    assert [(e.event_name, e.event_timestamp) for j in a for e in j.events] == \
           [(e.event_name, e.event_timestamp) for j in b for e in j.events]


def test_every_journey_has_a_known_outcome(result):
    known = {"browse_only", "cart_only", "stopped_at_signin", "abandoned_shipping",
             "abandoned_payment", "abandoned_review", "ready_to_order", "registered_only"}
    assert {j.outcome for j in result[0]} <= known
    for j in result[0]:
        assert (j.cart_id is None) == (j.outcome in {"browse_only", "registered_only"})


def test_no_order_events_yet_and_time_order_holds(result):
    for j in result[0]:
        assert "purchase" not in names(j)
        times = [e.event_timestamp for e in j.events]
        assert times == sorted(times)
        assert j.t_end >= times[-1]


def test_checkout_events_follow_the_funnel_order(result):
    rank = {n: i for i, n in enumerate(["checkout_intent", "signin_prompted", "sign_up", "login",
                                        "begin_checkout", "add_shipping_info", "add_payment_info"])}
    for j in result[0]:
        seq = [n for n in funnel_names(j) if n in rank]
        assert [rank[n] for n in seq] == sorted(rank[n] for n in seq)
        assert not ("sign_up" in seq and "login" in seq)
        if "begin_checkout" in seq:
            assert "sign_up" in seq or "login" in seq or j.customer_id is not None
        if "checkout_intent" in seq:
            assert j.has_items


def test_checkout_intent_share_matches_assumption(result, cfg):
    carts = [j for j in result[0] if j.cart_id is not None and j.has_items]
    share = np.mean(["checkout_intent" in names(j) for j in carts])
    assert share == pytest.approx(cfg["funnel"]["A3_cart_to_checkout_intent"], abs=0.04)


def test_guest_pass_rate_at_signin_prompt_follows_a5(result, cfg):
    a5 = cfg["funnel"]["A5_guest_stops_at_signin_prompt"]
    guests = [j for j in result[0]
              if "signin_prompted" in funnel_names(j) and "login" not in names(j)
              and (j.outcome == "stopped_at_signin" or "sign_up" in funnel_names(j))]
    expected = np.mean([1 - (a5["base"] + a5["device_adjustment"][j.session.device_type]) for j in guests])
    observed = np.mean(["sign_up" in funnel_names(j) for j in guests])
    assert observed == pytest.approx(expected, abs=0.05)


def test_checkout_completion_matches_a4(result, cfg):
    begun = [j for j in result[0] if "begin_checkout" in names(j)]
    done = [j for j in begun if j.outcome == "ready_to_order"]
    p = cfg["funnel"]["A4_step_pass"]
    p3 = cfg["funnel"]["P3_ring_shipping"]

    def expected(j):                                     # rings drop the shipping pass (planted P3)
        ship = p["shipping"] - (p3["drop"] + (p3["mobile_extra_drop"] if j.session.device_type == "mobile" else 0.0)
                                if j.has_ring else 0.0)
        return ship * p["payment"] * p["final_confirmation"]

    assert len(done) / len(begun) == pytest.approx(np.mean([expected(j) for j in begun]), abs=0.05)


def test_guest_events_have_no_customer_until_sign_in(result):
    for j in result[0]:
        n = names(j)
        if "sign_up" in n or "login" in n:
            cut = n.index("sign_up" if "sign_up" in n else "login")
            assert all(e.customer_id is None for e in j.events[:cut]) or j.customer_id is not None
            assert all(e.customer_id == j.customer_id for e in j.events[cut:])
            if j.cart_id is not None:
                assert j.cart_customer_id == j.customer_id


def test_customers_are_unique_and_consistent_with_sign_up_events(result):
    journeys, state = result
    sign_ups = [(j, e) for j in journeys for e in j.events if e.event_name == "sign_up"]
    assert len(sign_ups) == len(state.customers) > 0
    assert len({c.customer_id for c in state.customers}) == len(state.customers)
    assert len({c.email for c in state.customers}) == len(state.customers)
    by_id = {c.customer_id: c for c in state.customers}
    for j, e in sign_ups:
        c = by_id[e.customer_id]
        assert c.created_at == e.event_timestamp
        assert c.email.endswith("@example.com")
        assert c.email_verified_at is None or c.email_verified_at >= c.created_at
        assert c.identity_verification_status in {"unverified", "pending", "verified"}
        assert c.signup_source in {None, "direct", "organic", "social", "referral", "paid"}
        assert c.mobile_number.startswith("09") and len(c.mobile_number) == 11


def test_returning_customers_log_in_or_are_already_signed_in(result):
    journeys, state = result
    ids = {c.customer_id for c in state.customers}
    later = [j for j in journeys
             if j.customer_id in ids and "sign_up" not in names(j)]
    assert later                                   # at least some returning customers
    assert any("login" in names(j) for j in later)


def test_checkout_records_match_events(result):
    for j in result[0]:
        n = names(j)
        rec = j.checkout
        if "begin_checkout" not in n:
            assert rec is None
            continue
        assert rec.cart_id == j.cart_id and rec.customer_id == j.customer_id
        assert rec.completed_at is None or rec.completed_at >= rec.started_at
        if j.outcome == "ready_to_order":
            assert rec.status == "completed" and rec.current_step == "review"
            assert "add_payment_info" in n and j.payment_method in {"card", "ewallet", "cash_on_delivery"}
        else:
            assert rec.status == "abandoned"
            step = {"abandoned_shipping": "shipping", "abandoned_payment": "payment",
                    "abandoned_review": "review"}[j.outcome]
            assert rec.current_step == step
        ev = [e for e in j.events if e.event_name == "begin_checkout"][0]
        assert ev.checkout_id == rec.checkout_id


def test_checkout_ids_are_unique(result):
    ids = [j.checkout.checkout_id for j in result[0] if j.checkout]
    assert len(ids) == len(set(ids)) and ids


def test_customer_id_on_every_event_for_signed_in_sessions(result):
    for j in result[0]:
        n = names(j)
        if j.customer_id is not None and "sign_up" not in n and "login" not in n:
            assert all(e.customer_id == j.customer_id for e in j.events)
