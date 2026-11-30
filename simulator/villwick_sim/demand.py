"""Daily demand model.

Implements the multiplicative decomposition from the simulator specification
(section 4), after Hyndman and Athanasopoulos, Forecasting: Principles and
Practice, section 6.1 (y = S x T x R):

    weight(day) = trend x seasonality x weekday x payday x promotion
                  x price-change response x random noise

The weights are scaled so the sessions over the whole window add up to the
volume of the chosen tier (volume.tier in assumptions.yaml), then rounded to
whole sessions with the largest-remainder method, so the total is exact.

Category-level promotion effects are not applied here. The day record lists
which promotions are active, and the behavior model applies the category
targeting later.
"""

from __future__ import annotations

import calendar
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np


@dataclass(frozen=True)
class Promotion:
    """A campaign window. discount is a fraction (0.10 = 10 percent).

    category_ids and product_ids say what the discount applies to. When both
    are empty the promotion covers the whole catalog.
    """

    promotion_id: int
    start_date: date
    end_date: date
    discount: float = 0.0
    category_ids: tuple[int, ...] = ()
    product_ids: tuple[int, ...] = ()
    name: str = ""


@dataclass(frozen=True)
class DayDemand:
    """Demand for one day."""

    day: date
    sessions: int
    conversion_factor: float          # multiplier for the behavior model
    active_promotion_ids: tuple[int, ...] = field(default_factory=tuple)


def window_days(cfg: dict) -> list[date]:
    """Every date in the simulation window (24 months from the start date)."""
    start = date.fromisoformat(cfg["window"]["start_date"])
    months = cfg["window"]["months"]
    year = start.year + (start.month - 1 + months) // 12
    month = (start.month - 1 + months) % 12 + 1
    end = date(year, month, start.day)          # first day after the window
    return [start + timedelta(days=i) for i in range((end - start).days)]


def _is_payday(day: date, payday_cfg: dict) -> bool:
    last = calendar.monthrange(day.year, day.month)[1]
    for target in payday_cfg["days_of_month"]:
        target = min(target, last)               # 30th falls on the last day of February
        if abs(day.day - target) <= payday_cfg["window_days"]:
            return True
    return False


def _promotion_effect(day: date, promotions: list[Promotion], eff: dict) -> tuple[float, float, tuple[int, ...]]:
    """Return (traffic factor, conversion factor, active promotion ids)."""
    traffic = 1.0
    conversion = 1.0
    active: list[int] = []
    for promo in promotions:
        if promo.start_date <= day <= promo.end_date:
            active.append(promo.promotion_id)
            if promo.discount > 0:
                steps = promo.discount / 0.10
                traffic *= 1 + eff["traffic_lift_per_10pct_discount"] * steps
                conversion *= 1 + eff["conversion_lift_per_10pct_discount"] * steps
            else:
                traffic *= 1 + eff["seasonal_event_without_discount_lift"]
        elif 0 < (day - promo.end_date).days <= eff["post_promotion_dip_days"]:
            traffic *= eff["post_promotion_dip_multiplier"]
    return traffic, conversion, tuple(active)


def _price_change_factor(day: date, increase_dates: list[date], cfg: dict) -> float:
    """Small bump before an announced price increase, small dip after (A20)."""
    resp = cfg["pricing"]["A20_price_change_response"]
    factor = 1.0
    for effective in increase_dates:
        gap = (effective - day).days
        if 0 < gap <= resp["bump_before_days"]:
            factor *= resp["bump_multiplier"]
        elif -resp["dip_after_days"] <= gap <= 0:
            factor *= resp["dip_multiplier"]
    return factor


def _largest_remainder(values: np.ndarray, total: int) -> np.ndarray:
    """Round to whole numbers that add up exactly to total."""
    floors = np.floor(values).astype(int)
    shortfall = total - int(floors.sum())
    order = np.argsort(-(values - floors), kind="stable")
    floors[order[:shortfall]] += 1
    return floors


def daily_demand(
    cfg: dict,
    rng: np.random.Generator,
    promotions: list[Promotion] | None = None,
    price_increase_dates: list[date] | None = None,
) -> list[DayDemand]:
    """Sessions per day for the whole window, summing to the tier volume."""
    promotions = promotions or []
    price_increase_dates = price_increase_dates or []
    days = window_days(cfg)
    demand = cfg["demand"]
    season = demand["A6_seasonality"]
    share = season["share_on_traffic"]
    growth = demand["A15_monthly_growth"]
    start = days[0]

    weights = np.empty(len(days))
    conversion = np.empty(len(days))
    promo_ids: list[tuple[int, ...]] = []

    for i, day in enumerate(days):
        seasonal = season["monthly_multiplier"][day.month]
        trend = (1 + growth) ** ((day - start).days / 30.4375)
        weekday = demand["A16_weekday_multiplier"][day.weekday()]
        payday = demand["A16_payday"]["multiplier"] if _is_payday(day, demand["A16_payday"]) else 1.0
        promo_traffic, promo_conv, active = _promotion_effect(
            day, promotions, cfg["promotions"]["A9_effects"])
        price = _price_change_factor(day, price_increase_dates, cfg)

        weights[i] = (trend * seasonal ** share * weekday * payday
                      * promo_traffic * price)
        conversion[i] = seasonal ** (1 - share) * promo_conv
        promo_ids.append(active)

    sd = demand["noise_sd"]
    if sd > 0:
        weights *= rng.lognormal(mean=-(sd ** 2) / 2, sigma=sd, size=len(days))

    total = cfg["volume"]["sessions"][cfg["volume"]["tier"]]
    sessions = _largest_remainder(weights / weights.sum() * total, total)

    return [
        DayDemand(day=d, sessions=int(s), conversion_factor=float(c), active_promotion_ids=p)
        for d, s, c, p in zip(days, sessions, conversion, promo_ids)
    ]
