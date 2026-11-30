from datetime import date, timedelta

import numpy as np
import pytest

from tests.fixtures import metal_series, priced_catalog
from villwick_sim.config import load_assumptions
from villwick_sim.demand import window_days
from villwick_sim.pricing import build_price_book, repricing_dates


@pytest.fixture(scope="module")
def cfg():
    return load_assumptions()


@pytest.fixture(scope="module")
def book(cfg):
    return build_price_book(cfg, priced_catalog(), metal_series(), np.random.default_rng(5))


def variants():
    return [v for p in priced_catalog().products.values() for v in p.variants]


def test_repricing_happens_in_january_april_july_october(cfg):
    dates = repricing_dates(cfg)
    assert dates[0] == date(2025, 1, 1) and dates[-1] == date(2026, 10, 1)
    assert {d.month for d in dates} == {1, 4, 7, 10} and all(d.day == 1 for d in dates)


def test_price_history_ends_at_the_catalog_price(book):
    end = window_days(load_assumptions())[-1]
    assert all(book.list_price(v, end) == v.list_price for v in variants())


def test_each_change_continues_from_the_previous_price(book):
    by_variant = {}
    for c in sorted(book.changes, key=lambda c: c.effective_date):
        by_variant.setdefault(c.variant_id, []).append(c)
    for rows in by_variant.values():
        for a, b in zip(rows, rows[1:]):
            assert a.new_list_price == b.old_list_price
        assert all(c.new_list_price != c.old_list_price and c.new_list_price > 0 for c in rows)


def test_price_in_force_follows_the_changes(book):
    c = book.changes[0]
    v = next(x for x in variants() if x.variant_id == c.variant_id)
    assert book.list_price(v, c.effective_date - timedelta(days=1)) == c.old_list_price
    assert book.list_price(v, c.effective_date) == c.new_list_price


def test_cost_matches_the_catalog_snapshot_at_the_end(book):
    for v in variants():
        assert book.unit_cost(v, date(2026, 10, 31)) == pytest.approx(v.unit_cost, abs=0.02)


def test_cost_moves_with_the_metal_price(book):
    v = variants()[0]
    assert book.unit_cost(v, date(2025, 9, 15)) > book.unit_cost(v, date(2024, 11, 15))   # metal rose in year 1
    assert book.unit_cost(v, date(2026, 9, 15)) == pytest.approx(book.unit_cost(v, date(2026, 3, 15)), abs=0.02)


def test_margin_is_squeezed_in_year_one_and_recovers_in_year_two(book):
    def margin(day):
        return np.mean([1 - book.unit_cost(v, day) / book.list_price(v, day) for v in variants()])
    opening = margin(date(2024, 11, 15))
    low = min(margin(date(2024, 11, 1) + timedelta(days=30 * k)) for k in range(0, 12))
    assert low < opening - 0.01
    assert margin(date(2026, 10, 15)) > low


def test_announced_increases_are_repricing_dates_where_prices_rose(book, cfg):
    assert book.increase_dates and set(book.increase_dates) <= set(repricing_dates(cfg))
    for d in book.increase_dates:
        rows = [c for c in book.changes if c.effective_date == d]
        assert sum(c.new_list_price > c.old_list_price for c in rows) / len(variants()) >= 0.5


def test_same_seed_gives_same_history(cfg):
    a = build_price_book(cfg, priced_catalog(), metal_series(), np.random.default_rng(9))
    b = build_price_book(cfg, priced_catalog(), metal_series(), np.random.default_rng(9))
    assert a.changes == b.changes
