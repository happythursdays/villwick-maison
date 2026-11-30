"""Browsing and add-to-cart behavior (click-path model, slice A).

For each session this module produces the events a shopper leaves behind up to
the point where they hold a cart: landing, promotion banners, search, filters,
product lists, product views, add-to-cart, remove-from-cart and view-cart.
Checkout, sign-in, orders and returns come in later slices and continue from
Journey.t_end.

Timing: gaps between events are log-normal (median and sigma in
behavior.event_gap), so most steps take seconds and a few take minutes.
Prices: unit_price_at_add is the catalog list price less any active promotion
that covers the product. Repricing history is not applied yet.
"""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

import numpy as np

from .catalog import Catalog, Product, Variant
from .demand import DayDemand, Promotion
from .sessions import PH_TIME, SessionRecord, Visitor

SEARCH_TERMS = ["diamond ring", "gold necklace", "pearl earrings", "bracelet", "engagement",
                "gift for her", "sapphire", "rose gold", "silver", "stud earrings", "set"]
FILTERS = [("metal", ["18k yellow gold", "18k rose gold", "18k white gold", "Sterling silver 925"]),
           ("price", ["under 10000", "10000 to 30000", "over 30000"]),
           ("stone", ["Diamond", "Sapphire", "Emerald", "Freshwater pearl"]),
           ("sort", ["price_low_high", "price_high_low", "newest"])]
CONTENT = ["size_guide", "gift_wrap_info", "care_guide", "shipping_info"]
LANDING_LIST = {"/collections": "collections", "/products": "all_products", "/sets": "sets"}


@dataclass
class EventRecord:
    """One row of app.events (event_id is assigned when loading)."""

    session_id: object
    anonymous_id: object
    event_name: str
    event_timestamp: datetime            # UTC
    product_id: int | None = None
    variant_id: int | None = None
    cart_id: int | None = None
    bundle_id: int | None = None
    customer_id: object | None = None
    checkout_id: int | None = None
    order_id: int | None = None
    properties: dict | None = None
    data_origin: str = "synthetic"


@dataclass
class CartLine:
    """One row of app.cart_items."""

    cart_id: int
    variant_id: int
    quantity: int
    unit_price_at_add: float
    bundle_id: int | None
    added_at: datetime
    removed_at: datetime | None = None
    list_price_at_add: float = 0.0       # catalog price in force on the day of adding (0 = use the current one)


@dataclass
class Journey:
    """What one session did up to the cart."""

    session: SessionRecord
    events: list[EventRecord] = field(default_factory=list)
    cart_id: int | None = None
    cart_lines: list[CartLine] = field(default_factory=list)
    viewed_product_ids: list[int] = field(default_factory=list)
    bundle_seen: int | None = None
    t_end: datetime | None = None
    # Filled in by checkout.py
    outcome: str = "browse_only"
    customer_id: object | None = None          # set once the shopper is signed in
    cart_customer_id: object | None = None     # the guest cart merges into this customer's cart
    checkout: object | None = None             # CheckoutRecord, when checkout began
    payment_method: str | None = None
    has_ring: bool = False                     # any ring in the cart (drives planted effect P3)

    @property
    def has_items(self) -> bool:
        return any(line.removed_at is None for line in self.cart_lines)


def _weak_effects(cfg: dict, session) -> float:
    """Planted effects P14: two small lifts, close to the noise level."""
    w = cfg["weak_effects"]
    factor = 1.0
    if session.started_at.astimezone(PH_TIME).hour >= w["W1_evening_from_hour"]:
        factor *= w["W1_evening_cart_multiplier"]
    if session.traffic_source == "paid":
        factor *= w["W2_paid_cart_multiplier"]
    return factor


def catalog_product(catalog: Catalog, variant_id: int) -> int:
    """Product id of a variant."""
    for product in catalog.products.values():
        if any(v.variant_id == variant_id for v in product.variants):
            return product.product_id
    raise KeyError(variant_id)


def product_popularity(cfg: dict, catalog: Catalog, rng: np.random.Generator,
                       aspirational: list[int] | None = None) -> dict[int, float]:
    """Fixed popularity weight per product: tier weight x log-normal spread.

    Aspirational products (planted effect P4) are viewed more than their tier suggests.
    """
    b = cfg["behavior"]
    boost = b["P4_aspirational"]["view_popularity_boost"]
    out = {
        pid: b["tier_popularity"][catalog.products[pid].price_tier]
        * float(rng.lognormal(0.0, b["popularity_sigma"]))
        for pid in catalog.product_ids
    }
    for pid in aspirational or []:
        out[pid] *= boost
    return out


def plant_aspirational_products(cfg: dict, catalog: Catalog, rng: np.random.Generator) -> list[int]:
    """Planted effect P4: a few products that are wishlisted heavily but rarely bought."""
    spec = cfg["behavior"]["P4_aspirational"]
    pool = [pid for pid in catalog.product_ids if catalog.products[pid].price_tier == spec["tier"]]
    if len(pool) < spec["count"]:
        pool = catalog.product_ids
    picks = rng.choice(len(pool), size=min(spec["count"], len(pool)), replace=False)
    return sorted(pool[int(i)] for i in picks)


def _applies(promo: Promotion, product: Product) -> bool:
    if not promo.category_ids and not promo.product_ids:
        return True
    return product.product_id in promo.product_ids or product.category_id in promo.category_ids


def _discount(promos: list[Promotion], product: Product) -> float:
    return max((p.discount for p in promos if _applies(p, product)), default=0.0)


class _Clock:
    """Moves forward by log-normal gaps and stamps events."""

    def __init__(self, start: datetime, cfg: dict, rng: np.random.Generator, resume: bool = False):
        gap = cfg["behavior"]["event_gap"]
        self.t = start
        self._mu = math.log(gap["median_seconds"])
        self._sigma = gap["sigma"]
        self._rng = rng
        self._first = not resume          # a resumed clock always moves forward from its start

    def tick(self) -> datetime:
        if self._first:
            self._first = False
            return self.t
        seconds = max(1, int(round(self._rng.lognormal(self._mu, self._sigma))))
        self.t = self.t + timedelta(seconds=seconds)
        return self.t


def _pick_weighted(rng: np.random.Generator, ids: list[int], weights: list[float]) -> int:
    w = np.array(weights, dtype=float)
    return ids[int(rng.choice(len(ids), p=w / w.sum()))]


def simulate_browse(
    cfg: dict,
    catalog: Catalog,
    session: SessionRecord,
    visitor: Visitor,
    day: DayDemand,
    active_promos: list[Promotion],
    popularity: dict[int, float],
    rng: np.random.Generator,
    cart_ids: "itertools.count",
    cart_affinity: dict[int, float] | None = None,
    is_customer: bool = False,
) -> Journey:
    """Simulate one session up to the cart."""
    b = cfg["behavior"]
    f = cfg["funnel"]
    journey = Journey(session)
    clock = _Clock(session.started_at, cfg, rng)

    def emit(name: str, **kw) -> EventRecord:
        ev = EventRecord(session.session_id, session.anonymous_id, name, clock.tick(), **kw)
        journey.events.append(ev)
        return ev

    # 1. Landing page and any promotion banner.
    emit("page_view", properties={"page": session.landing_page})
    if active_promos and rng.random() < b["banner_view_prob_when_active"]:
        promo = active_promos[int(rng.integers(len(active_promos)))]
        emit("view_promotion", properties={"promotion_id": promo.promotion_id})
        if rng.random() < b["banner_click_prob"]:
            emit("select_promotion", properties={"promotion_id": promo.promotion_id})

    # 2. Does this session go on to view products?
    is_viewer = rng.random() < f["A1_product_view_share"]
    if not is_viewer:
        if session.landing_page in LANDING_LIST or rng.random() < b["home_extra_list_prob"]:
            emit("view_item_list", properties={"list": LANDING_LIST.get(session.landing_page, "collections")})
        journey.t_end = clock.t
        return journey

    # 3. Browse products.
    shopper = visitor.shopper_type
    p_geo = b["extra_products_geometric_p"][shopper]
    n_products = int(rng.geometric(p_geo))                  # at least 1; mean 1 / p
    weights = {
        pid: popularity[pid] * (1.0 + b["promo_product_boost"] * (_discount(active_promos, catalog.products[pid]) > 0))
        for pid in catalog.product_ids
    }

    bundle_prob = b["bundle_view_prob"]["set_shopper" if shopper == "set_shopper" else "other"]
    if session.landing_page == "/sets":
        bundle_prob = max(bundle_prob, b["bundle_view_prob"]["sets_landing_min"])
    if catalog.bundles and rng.random() < bundle_prob:
        _browse_bundle(cfg, catalog, journey, emit, rng, active_promos)

    list_name = LANDING_LIST.get(session.landing_page, "collections")
    if rng.random() < b["search_before_browse_prob"]:
        term = SEARCH_TERMS[int(rng.integers(len(SEARCH_TERMS)))]
        emit("search", properties={"query": term})
        list_name = "search"

    ids = catalog.product_ids
    viewed: list[int] = []
    for i in range(n_products):
        if i == 0 or rng.random() < b["new_list_prob_between_products"]:
            if i > 0:
                list_name = ("collections", "all_products")[int(rng.integers(2))]
            emit("view_item_list", properties={"list": list_name})
            if rng.random() < b["filter_prob_per_list"]:
                kind, values = FILTERS[int(rng.integers(len(FILTERS)))]
                emit("filter_applied", properties={"filter": kind, "value": values[int(rng.integers(len(values)))]})
        pid = _pick_weighted(rng, ids, [weights[x] for x in ids])
        emit("select_item", product_id=pid, properties={"list": list_name})
        emit("view_item", product_id=pid)
        viewed.append(pid)
        if rng.random() < b["select_content_prob"]:
            emit("select_content", product_id=pid, properties={"content": CONTENT[int(rng.integers(len(CONTENT)))]})
    journey.viewed_product_ids = viewed

    # 4. Add to cart.
    mods = b["add_to_cart_modifiers"]
    p_cart = (f["A2_add_to_cart_share"] / f["A1_product_view_share"]
              * mods["device"][session.device_type]
              * mods["returning"]["new" if session.is_new_visitor else "returning"]
              * mods["shopper_type"][shopper]
              * (mods["known_customer"] if is_customer else 1.0)
              * _weak_effects(cfg, session)
              * day.conversion_factor)
    p_cart = min(p_cart, 0.95)
    if journey.cart_id is None and rng.random() < p_cart:
        _fill_cart(cfg, catalog, journey, emit, clock, rng, active_promos, viewed, cart_ids, cart_affinity or {}, day)

    journey.t_end = clock.t
    return journey


def _browse_bundle(cfg, catalog, journey, emit, rng, active_promos) -> None:
    """A set shopper looks at a bundle page. Adding it is decided with the cart."""
    bid = int(rng.choice(sorted(catalog.bundles)))
    emit("view_item_list", properties={"list": "sets"})
    emit("select_item", bundle_id=bid, properties={"list": "sets"})
    emit("view_item", bundle_id=bid)
    journey.bundle_seen = bid


def _fill_cart(cfg, catalog, journey, emit, clock, rng, active_promos, viewed, cart_ids, affinity, day) -> None:
    b = cfg["behavior"]
    qty_keys = [int(k) for k in b["quantity"]]
    qty_p = np.array(list(b["quantity"].values()), dtype=float)
    journey.cart_id = next(cart_ids)
    cart_id = journey.cart_id
    bundle_seen = journey.bundle_seen

    def add_line(variant: Variant, qty: int, price: float, bundle_id=None) -> CartLine:
        ev = emit("add_to_cart", product_id=variant.product_id, variant_id=variant.variant_id,
                  cart_id=cart_id, bundle_id=bundle_id, properties={"quantity": qty, "price": price})
        line = CartLine(cart_id, variant.variant_id, qty, price, bundle_id, ev.event_timestamp,
                        list_price_at_add=catalog.list_price(variant, day.day))
        journey.cart_lines.append(line)
        return line

    if bundle_seen is not None and rng.random() < 0.5:
        bundle = catalog.bundles[bundle_seen]
        for pid in bundle.product_ids:
            product = catalog.products[pid]
            variant = product.variants[int(rng.integers(len(product.variants)))]
            add_line(variant, 1, round(catalog.list_price(variant, day.day) * (1 - bundle.discount_pct), 2), bundle.bundle_id)
    else:
        w = np.array([affinity.get(pid, 1.0) for pid in viewed], dtype=float)
        first = int(rng.choice(len(viewed), p=w / w.sum()))
        picks = [viewed[first]]
        remaining = [i for i in range(len(viewed)) if i != first]
        for prob in (b["second_line_prob"], b["third_line_prob"]):   # more products from those viewed
            if not remaining or rng.random() >= prob:
                break
            ww = w[remaining]
            pick = remaining[int(rng.choice(len(remaining), p=ww / ww.sum()))]
            picks.append(viewed[pick])
            remaining.remove(pick)
        for pid in dict.fromkeys(picks):                      # no duplicate product lines
            product = catalog.products[pid]
            variant = product.variants[int(rng.integers(len(product.variants)))]
            qty = int(rng.choice(qty_keys, p=qty_p / qty_p.sum()))
            price = round(catalog.list_price(variant, day.day) * (1 - _discount(active_promos, product)), 2)
            add_line(variant, qty, price)

    # Some shoppers take a line back out.
    for line in list(journey.cart_lines):
        if rng.random() < b["remove_line_prob"]:
            ev = emit("remove_from_cart", variant_id=line.variant_id, cart_id=cart_id,
                      properties={"quantity": line.quantity})
            line.removed_at = ev.event_timestamp
    if rng.random() < b["view_cart_prob"]:
        emit("view_cart", cart_id=cart_id)
    rings = {cid for cid, name in catalog.category_names.items() if name == "Rings"}
    journey.has_ring = any(catalog.products[catalog_product(catalog, line.variant_id)].category_id in rings
                           for line in journey.cart_lines if line.removed_at is None)


def browse_sessions(
    cfg: dict,
    catalog: Catalog,
    days: list[DayDemand],
    sessions: list[SessionRecord],
    visitors: list[Visitor],
    promotions: list[Promotion],
    rng: np.random.Generator,
    aspirational: list[int] | None = None,
    is_customer=None,
    after_each=None,
) -> list[Journey]:
    """Run the browsing model over every session, in time order.

    is_customer(visitor_index) says whether the visitor already has an account, and
    after_each(journey, visitor) lets the caller continue each session (checkout)
    before the next one starts, so accounts created earlier are known later.
    """
    by_day = {d.day: d for d in days}
    promo_by_id = {p.promotion_id: p for p in promotions}
    popularity = product_popularity(cfg, catalog, rng, aspirational)
    affinity = {pid: cfg["behavior"]["P4_aspirational"]["cart_affinity"] for pid in aspirational or []}
    cart_ids = itertools.count(1)
    journeys = []
    for s in sessions:
        local_day: date = s.started_at.astimezone(PH_TIME).date()
        day = by_day[local_day]
        active = [promo_by_id[i] for i in day.active_promotion_ids if i in promo_by_id]
        journey = simulate_browse(cfg, catalog, s, visitors[s.visitor_index], day, active,
                                  popularity, rng, cart_ids, affinity,
                                  bool(is_customer and is_customer(s.visitor_index)))
        if after_each is not None:
            after_each(journey, visitors[s.visitor_index])
        journeys.append(journey)
    return journeys
