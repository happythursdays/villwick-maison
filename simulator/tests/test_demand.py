import copy
from datetime import date

import numpy as np
import pytest

from villwick_sim.config import load_assumptions
from villwick_sim.demand import Promotion, daily_demand, window_days


@pytest.fixture
def cfg():
    return load_assumptions()


@pytest.fixture
def flat(cfg):
    """A copy with every random and seasonal effect switched off."""
    flat = copy.deepcopy(cfg)
    flat["demand"]["noise_sd"] = 0
    flat["demand"]["A15_monthly_growth"] = 0
    flat["demand"]["A6_seasonality"]["monthly_multiplier"] = {m: 1.0 for m in range(1, 13)}
    flat["demand"]["A16_weekday_multiplier"] = [1.0] * 7
    flat["demand"]["A16_payday"]["multiplier"] = 1.0
    flat["volume"]["tier"] = "baseline"
    return flat


def run(cfg, seed=1, **kwargs):
    return daily_demand(cfg, np.random.default_rng(seed), **kwargs)


def by_day(result):
    return {d.day: d for d in result}


def test_window_is_730_days_from_nov_2024_to_oct_2026(cfg):
    days = window_days(cfg)
    assert len(days) == 730
    assert days[0] == date(2024, 11, 1)
    assert days[-1] == date(2026, 10, 31)


@pytest.mark.parametrize("tier", ["dev", "test", "baseline"])
def test_sessions_add_up_to_the_tier_volume(cfg, tier):
    cfg["volume"]["tier"] = tier
    total = sum(d.sessions for d in run(cfg))
    assert total == cfg["volume"]["sessions"][tier]


def test_same_seed_gives_identical_output_and_other_seeds_differ(cfg):
    a, b, c = run(cfg, 7), run(cfg, 7), run(cfg, 8)
    assert [d.sessions for d in a] == [d.sessions for d in b]
    assert [d.sessions for d in a] != [d.sessions for d in c]


def test_december_is_busier_than_july(flat, cfg):
    # Seasonality only (growth, weekday, payday and noise are off in `flat`).
    # Half of the seasonal effect acts on traffic, so the ratio is sqrt(1.45 / 0.85).
    flat["demand"]["A6_seasonality"]["monthly_multiplier"] = cfg["demand"]["A6_seasonality"]["monthly_multiplier"]
    days = run(flat)
    dec = sum(d.sessions for d in days if d.day.month == 12) / 62
    jul = sum(d.sessions for d in days if d.day.month == 7) / 62
    assert dec / jul == pytest.approx((1.45 / 0.85) ** 0.5, rel=0.02)


def test_traffic_grows_across_the_window(flat):
    flat["demand"]["A15_monthly_growth"] = 0.025
    days = run(flat)
    first = sum(d.sessions for d in days[:90])
    last = sum(d.sessions for d in days[-90:])
    assert last > first * 1.5


def test_payday_is_busier_and_february_uses_the_last_day(flat):
    flat["demand"]["A16_payday"]["multiplier"] = 1.5
    days = by_day(run(flat))
    assert days[date(2025, 3, 15)].sessions > days[date(2025, 3, 20)].sessions * 1.3
    assert days[date(2025, 2, 28)].sessions > days[date(2025, 2, 20)].sessions * 1.3


def test_weekday_multiplier_is_applied(flat):
    flat["demand"]["A16_weekday_multiplier"] = [1, 1, 1, 1, 1, 2.0, 1]   # Saturday doubles
    days = by_day(run(flat))
    assert days[date(2025, 3, 8)].sessions > days[date(2025, 3, 5)].sessions * 1.8


def test_discounted_promotion_lifts_traffic_and_conversion_then_dips(flat):
    promo = Promotion(1, date(2025, 6, 1), date(2025, 6, 10), discount=0.10)
    days = by_day(run(flat, promotions=[promo]))
    quiet = days[date(2025, 5, 15)]
    during = days[date(2025, 6, 5)]
    dip = days[date(2025, 6, 15)]
    assert during.sessions > quiet.sessions * 1.05
    assert during.conversion_factor > 1.1
    assert during.active_promotion_ids == (1,)
    assert dip.sessions < quiet.sessions
    assert quiet.active_promotion_ids == ()


def test_event_without_discount_lifts_traffic_but_not_conversion(flat):
    promo = Promotion(2, date(2025, 2, 1), date(2025, 2, 14), discount=0.0)
    days = by_day(run(flat, promotions=[promo]))
    assert days[date(2025, 2, 5)].sessions > days[date(2025, 1, 15)].sessions
    assert days[date(2025, 2, 5)].conversion_factor == pytest.approx(1.0)


def test_price_increase_bumps_before_and_dips_after(flat):
    effective = date(2025, 4, 1)
    days = by_day(run(flat, price_increase_dates=[effective]))
    assert days[date(2025, 3, 28)].sessions > days[date(2025, 3, 10)].sessions
    assert days[date(2025, 4, 3)].sessions < days[date(2025, 3, 10)].sessions
