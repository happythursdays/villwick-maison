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
from .demand import DayDemand, Promotion, daily_demand
from .orders import OrderResult, place_orders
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


def simulate(cfg: dict, catalog: Catalog, promotions: list[Promotion], seed: int) -> Simulation:
    """Run every stage. The same seed and configuration always give the same data."""
    rngs = [np.random.default_rng(s) for s in np.random.SeedSequence(seed).spawn(10)]
    days = daily_demand(cfg, rngs[0], promotions=promotions)
    sessions, visitors = generate_sessions(cfg, days, rngs[1])
    aspirational = plant_aspirational_products(cfg, catalog, rngs[2])
    state = new_state(rngs[3])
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
    return Simulation(seed, days, visitors, journeys, state, orders, wishlist, aspirational, report, cfg)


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
        },
    }
