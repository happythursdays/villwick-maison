"""Small reference tables: banners (follow the promotion calendar) and the consent log."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

import numpy as np

from .checkout import CheckoutState
from .demand import Promotion, window_days

EVERGREEN = [
    ("New arrivals", "/new"),
    ("The bridal edit", "/collections/bridal"),
    ("Everyday essentials", "/collections/everyday"),
]


@dataclass
class Banner:
    """One row of app.banners."""

    banner_id: int
    placement: str                        # hero_carousel | promo_slot
    headline: str
    link_target: str | None
    promotion_id: int | None
    position: int
    start_date: date
    end_date: date


@dataclass
class ConsentRecord:
    """One row of app.consent_log."""

    consent_id: int
    customer_id: object
    consent_type: str                     # terms | privacy | marketing
    document_version: str
    accepted: bool
    recorded_at: datetime


def make_banners(cfg: dict, promotions: list[Promotion]) -> list[Banner]:
    """Three evergreen hero slides for the whole window, plus a hero slide and a promo slot per campaign."""
    days = window_days(cfg)
    start, end = days[0], days[-1]
    banners: list[Banner] = []

    def add(placement, headline, link, promo_id, position, s, e):
        banners.append(Banner(len(banners) + 1, placement, headline, link, promo_id, position, s, e))

    for position, (headline, link) in enumerate(EVERGREEN, start=3):
        add("hero_carousel", headline, link, None, position, start, end)
    for promo in sorted(promotions, key=lambda p: p.start_date):
        label = promo.name or f"Campaign {promo.promotion_id}"
        add("hero_carousel", label, f"/promotions/{promo.promotion_id}", promo.promotion_id, 1,
            promo.start_date, promo.end_date)
        add("promo_slot", label, f"/promotions/{promo.promotion_id}", promo.promotion_id, 1,
            promo.start_date, promo.end_date)
    return banners


def make_consent_log(cfg: dict, state: CheckoutState, rng: np.random.Generator) -> list[ConsentRecord]:
    """Every customer accepts terms and privacy at sign-up; marketing is optional."""
    c = cfg["consent"]
    switch = datetime.fromisoformat(c["new_version_from"])
    rows: list[ConsentRecord] = []
    for customer in state.customers:
        version = c["versions"][1] if customer.created_at.replace(tzinfo=None) >= switch else c["versions"][0]
        when = customer.created_at
        for kind in ("terms", "privacy"):
            rows.append(ConsentRecord(len(rows) + 1, customer.customer_id, kind, version, True, when))
        rows.append(ConsentRecord(len(rows) + 1, customer.customer_id, "marketing", version,
                                  bool(rng.random() < c["marketing_opt_in_share"]), when + timedelta(seconds=1)))
    return rows
