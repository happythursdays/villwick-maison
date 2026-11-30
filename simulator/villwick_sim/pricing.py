"""Price and cost history (planted effects P8 and P9).

Unit cost of a variant in a month = metal weight x scale x that month's metal price
+ stone + labor. The scale is fixed per variant so the cost at the end of the window
equals the catalog's current_unit_cost (it absorbs purity and loss, which the seed
applied when it computed that number).

List prices change at the repricing months (January, April, July, October). Each
repricing passes a share (A8) of the metal cost change since the previous repricing
into the price, in proportion to the metal's share of total cost:

    new_price = old_price x (1 + pass_through x metal_cost_change / total_cost_at_last_repricing)

The catalog's list_price is the price at the end of the window, so the history is
built backwards from it and the last row of price_changes always ends at that price.
In year 2 each repricing also adds a small margin rebuild (P8_year2_margin_rebuild).
Between repricings costs keep moving while prices do not, so margin is squeezed
while metal climbs (year 1) and recovers once it flattens (year 2, P8). Repricings
that raise prices are announced, which feeds the demand bump before and dip after (P9).
"""

from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass
from datetime import date

import numpy as np

from .catalog import Catalog, Variant
from .demand import window_days

METAL_SERIES = {"18k": "gold", "Sterling": "silver", "Platinum": "platinum"}


def metal_series(product_metal: str) -> str:
    for prefix, series in METAL_SERIES.items():
        if product_metal.startswith(prefix):
            return series
    raise ValueError(f"unknown metal {product_metal!r}")


@dataclass(frozen=True)
class PriceChange:
    """One row of app.price_changes."""

    variant_id: int
    old_list_price: float
    new_list_price: float
    effective_date: date
    reason: str = "metal_cost"


def _first(day: date) -> date:
    return date(day.year, day.month, 1)


def _round_price(price: float) -> float:
    step = 50.0 if price < 50_000 else 500.0
    return round(price / step) * step


class PriceBook:
    """Look up list price and unit cost by variant and local day."""

    def __init__(self, steps, cost_inputs, metal_prices, changes, increase_dates):
        self._steps = steps                    # variant_id -> (dates, prices)
        self._inputs = cost_inputs             # variant_id -> (series, grams x scale, stone + labor)
        self._metal = metal_prices
        self.changes: list[PriceChange] = changes
        self.increase_dates: list[date] = increase_dates

    def list_price(self, variant: Variant, day: date) -> float:
        dates, prices = self._steps[variant.variant_id]
        return prices[max(0, bisect_right(dates, day) - 1)]

    def unit_cost(self, variant: Variant, day: date) -> float:
        series, effective_grams, fixed = self._inputs[variant.variant_id]
        month = _first(day)
        price = self._metal.get((month, series))
        if price is None:                       # outside the seeded series: use the nearest month
            months = sorted(m for m, s in self._metal if s == series)
            month = months[0] if month < months[0] else months[-1]
            price = self._metal[(month, series)]
        return round(effective_grams * price + fixed, 2)


def repricing_dates(cfg: dict) -> list[date]:
    """First day of every repricing month after the first month of the window."""
    days = window_days(cfg)
    start, end = days[0], days[-1]
    out = []
    year, month = start.year, start.month
    while date(year, month, 1) <= end:
        d = date(year, month, 1)
        if d > start and month in cfg["pricing"]["repricing_months"]:
            out.append(d)
        month += 1
        if month == 13:
            year, month = year + 1, 1
    return out


def build_price_book(cfg: dict, catalog: Catalog, metal_prices: dict, rng: np.random.Generator) -> PriceBook:
    """Build the price history for every variant that has cost inputs."""
    p = cfg["pricing"]
    days = window_days(cfg)
    start = days[0]
    dates = repricing_dates(cfg)
    year_one_end = date(start.year + 1, start.month, 1)
    final_month = _first(days[-1])

    steps, inputs, changes = {}, {}, []
    pass_by_round: dict[date, float] = {}
    for d in dates:                             # one pass-through share per repricing, same for all products
        low, high = p["A8_pass_through_range"]
        share = float(rng.uniform(low, high))
        share *= p["P8_year2_catch_up"] if d >= year_one_end else p["P8_year1_squeeze"]
        share = min(1.5, share)
        pass_by_round[d] = share

    for product in catalog.products.values():
        series = metal_series(product.metal) if product.metal else None
        for v in product.variants:
            if series is None or v.metal_weight_g <= 0:
                steps[v.variant_id] = ([start], [v.list_price])
                inputs[v.variant_id] = (series or "gold", 0.0, v.unit_cost)
                continue
            fixed = v.stone_cost + v.labor_cost
            anchor_price = metal_prices[(final_month, series)]
            scale = (v.unit_cost - fixed) / (v.metal_weight_g * anchor_price)
            grams = v.metal_weight_g * scale
            inputs[v.variant_id] = (series, grams, fixed)

            def cost_at(day: date) -> float:
                return grams * metal_prices[(_first(day), series)] + fixed

            # Growth factor at each repricing, from the metal move since the previous one.
            growth = []
            previous = start
            for d in dates:
                before = cost_at(previous)
                rebuild = p["P8_year2_margin_rebuild"] if d >= year_one_end else 0.0
                growth.append((1 + pass_by_round[d] * (cost_at(d) - before) / before) * (1 + rebuild))
                previous = d
            # Build backwards from the final price, rounding as a shop would.
            prices = [v.list_price]
            for g in reversed(growth):
                prices.append(_round_price(prices[-1] / g))
            prices.reverse()                    # prices[0] = opening price, prices[k] after repricing k
            step_dates, step_prices = [start], [prices[0]]
            for d, old, new in zip(dates, prices[:-1], prices[1:]):
                if new != old:
                    step_dates.append(d)
                    step_prices.append(new)
                    changes.append(PriceChange(v.variant_id, old, new, d))
            steps[v.variant_id] = (step_dates, step_prices)

    increases = sorted({c.effective_date for c in changes
                        if c.new_list_price > c.old_list_price})
    # An increase is "announced" when most variants rose; ignore rounding noise on a few.
    rose = {d: sum(1 for c in changes if c.effective_date == d and c.new_list_price > c.old_list_price)
            for d in increases}
    total = max(1, len(steps))
    announced = [d for d in increases if rose[d] / total >= p["announce_min_share"]]
    return PriceBook(steps, inputs, metal_prices, changes, announced)
