"""The whole simulator in one call: demand -> sessions -> browsing -> checkout ->
orders -> wishlists -> data-quality problems."""

from __future__ import annotations

import subprocess
from collections import Counter
from dataclasses import dataclass, field
from datetime import date

import numpy as np

from .browse import Journey, browse_sessions, plant_aspirational_products
from .catalog import Catalog
from .checkout import CheckoutState, new_state, simulate_checkout
from dataclasses import replace

from .demand import DayDemand, Promotion, daily_demand
from .extras import Banner, ConsentRecord, make_banners, make_consent_log
from .orders import OrderResult, place_orders
from .pricing import PriceBook, PriceChange, build_price_book
from .quality import QualityReport, add_event_noise, blank_optional_fields, inject_bots
from .sessions import Visitor, generate_sessions
from .wishlists import WishlistItem, add_wishlists


@dataclass
class Simulation:
    seed: int
    days: list[DayDemand]
    visitors: list[Visitor]
    journeys: list[Journey]                    # every session, bots included, in start-time order
    state: CheckoutState                       # customers
    orders: OrderResult
    wishlist: list[WishlistItem]
    aspirational_product_ids: list[int]
    quality: QualityReport
    cfg: dict = field(repr=False, default_factory=dict)
    catalog: Catalog | None = field(repr=False, default=None)
    price_changes: list[PriceChange] = field(default_factory=list)
    banners: list[Banner] = field(default_factory=list)
    consent_log: list[ConsentRecord] = field(default_factory=list)


def simulate(cfg: dict, catalog: Catalog, promotions: list[Promotion], seed: int,
             metal_prices: dict | None = None) -> Simulation:
    """Run every stage. The same seed and configuration always give the same data."""
    rngs = [np.random.default_rng(s) for s in np.random.SeedSequence(seed).spawn(13)]
    price_changes: list[PriceChange] = []
    increase_dates: list = []
    if metal_prices:                                   # price history needs the metal price series
        book = build_price_book(cfg, catalog, metal_prices, rngs[10])
        catalog = replace(catalog, price_book=book)
        price_changes, increase_dates = book.changes, book.increase_dates
    days = daily_demand(cfg, rngs[0], promotions=promotions, price_increase_dates=increase_dates)
    sessions, visitors = generate_sessions(cfg, days, rngs[1])
    aspirational = plant_aspirational_products(cfg, catalog, rngs[2])
    state = new_state(rngs[3])
    state.aspirational = frozenset(aspirational)
    journeys = browse_sessions(
        cfg, catalog, days, sessions, visitors, promotions, rngs[4], aspirational,
        is_customer=lambda index: index in state.by_visitor,
        after_each=lambda journey, visitor: simulate_checkout(cfg, journey, visitor, state, rngs[5]))
    for journey in journeys:
        if journey.t_end is None:
            journey.t_end = journey.events[-1].event_timestamp
    orders = place_orders(cfg, catalog, promotions, journeys, state, rngs[6])
    wishlist = add_wishlists(cfg, journeys, aspirational, rngs[7])

    report = QualityReport()
    bots = inject_bots(cfg, catalog, len(journeys), rngs[8])
    report.bot_session_ids = [b.session.session_id for b in bots]
    journeys = journeys + bots
    add_event_noise(cfg, journeys, report, rngs[9])
    blank_optional_fields(cfg, journeys, state, report, rngs[9])
    journeys.sort(key=lambda j: j.session.started_at)
    banners = make_banners(cfg, promotions)
    consent_log = make_consent_log(cfg, state, rngs[11])
    return Simulation(seed, days, visitors, journeys, state, orders, wishlist, aspirational, report, cfg,
                      catalog, price_changes, banners, consent_log)


def _code_version() -> str:
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, timeout=5)
        return out.stdout.strip() or "unknown"
    except Exception:
        return "unknown"


def ground_truth(sim: Simulation) -> dict:
    """What was planted, for ground_truth.json (opened only after the findings are written)."""
    cfg = sim.cfg
    q = sim.quality
    return {
        "seed": sim.seed,
        "run_date": date.today().isoformat(),
        "code_version": _code_version(),
        "volume_tier": cfg["volume"]["tier"],
        "assumptions": cfg,
        "planted": {
            "P4_aspirational_product_ids": sim.aspirational_product_ids,
            "P5_ring_return_rate": cfg["orders"]["A10_return_rate"],
            "A9_promotion_effects": cfg["promotions"]["A9_effects"],
            "A13_set_discount": cfg["sets"]["A13_set_discount"],
            "A20_price_change_response": cfg["pricing"]["A20_price_change_response"],
            "P3_ring_shipping": cfg["funnel"]["P3_ring_shipping"],
            "P8_margin_squeeze": {k: cfg["pricing"][k] for k in
                                  ("A8_pass_through_range", "P8_year1_squeeze", "P8_year2_catch_up")},
            "P9_announced_increase_dates": [d.isoformat() for d in (
                sim.catalog.price_book.increase_dates if sim.catalog and sim.catalog.price_book else [])],
            "P14_weak_effects": cfg["weak_effects"],
            "P13_decoys": {
                "D1": "Traffic source 'direct' looks like the best channel because returning visitors, who "
                      "convert more, mostly arrive as direct. Share: " + str(cfg["visitors"]["D1_returning_direct_share"]),
                "D2": "Customers who wishlist look more valuable because they visit more often. "
                      "No effect of wishlisting on buying is planted.",
            },
        },
        "shopper_type_counts": dict(Counter(v.shopper_type for v in sim.visitors)),
        "data_quality": {
            "bot_session_count": len(q.bot_session_ids),
            "bot_session_ids": [str(i) for i in q.bot_session_ids],
            "duplicate_events": q.duplicate_events,
            "out_of_order_events": q.out_of_order_events,
            "missing_values": q.missing,
        },
        "totals": {
            "sessions": len(sim.journeys),
            "customers": len(sim.state.customers),
            "orders": len(sim.orders.orders),
            "wishlist_items": len(sim.wishlist),
            "price_changes": len(sim.price_changes),
            "banners": len(sim.banners),
            "consent_log": len(sim.consent_log),
        },
    }
