from collections import Counter
from datetime import date

import numpy as np
import pytest

from tests.fixtures import small_catalog
from villwick_sim.browse import browse_sessions, product_popularity
from villwick_sim.config import load_assumptions
from villwick_sim.demand import Promotion, daily_demand
from villwick_sim.sessions import generate_sessions

EVENT_NAMES = {
    "page_view", "view_item_list", "select_item", "view_item", "search", "filter_applied",
    "select_content", "add_to_wishlist", "remove_from_wishlist", "add_to_cart", "remove_from_cart",
    "view_cart", "view_promotion", "select_promotion", "checkout_intent", "signin_prompted",
    "sign_up", "login", "begin_checkout", "add_shipping_info", "add_payment_info", "purchase", "refund",
}

PROMOS = [Promotion(1, date(2024, 11, 15), date(2024, 12, 24), 0.10, category_ids=(1,))]


@pytest.fixture(scope="module")
def cfg():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "test"
    return cfg


def run(cfg, seed=3, promos=PROMOS):
    days = daily_demand(cfg, np.random.default_rng(seed), promotions=promos)
    sessions, visitors = generate_sessions(cfg, days, np.random.default_rng(seed + 1))
    return browse_sessions(cfg, small_catalog(), days, sessions, visitors, promos, np.random.default_rng(seed + 2))


@pytest.fixture(scope="module")
def journeys(cfg):
    return run(cfg)


def test_same_seed_gives_same_events(cfg):
    cfg = dict(cfg, volume=dict(cfg["volume"], tier="dev"))
    a, b = run(cfg), run(cfg)
    key = lambda js: [(e.event_name, e.event_timestamp, e.product_id, e.cart_id) for j in js for e in j.events]
    assert key(a) == key(b)


def test_every_session_has_a_journey_starting_with_a_page_view(journeys, cfg):
    assert len(journeys) == cfg["volume"]["sessions"]["test"]
    assert all(j.events[0].event_name == "page_view" for j in journeys)
    assert all(j.events[0].event_timestamp == j.session.started_at for j in journeys)


def test_only_known_event_names_and_no_later_stage_events(journeys):
    names = {e.event_name for j in journeys for e in j.events}
    assert names <= EVENT_NAMES
    assert not names & {"checkout_intent", "begin_checkout", "purchase", "login", "sign_up"}


def test_events_are_in_time_order_and_t_end_is_last(journeys):
    for j in journeys:
        times = [e.event_timestamp for e in j.events]
        assert times == sorted(times)
        assert j.t_end == times[-1]


def test_product_view_share_matches_assumption(journeys, cfg):
    share = sum(any(e.event_name == "view_item" for e in j.events) for j in journeys) / len(journeys)
    assert share == pytest.approx(cfg["funnel"]["A1_product_view_share"], abs=0.03)


def test_add_to_cart_share_matches_assumption(journeys, cfg):
    share = sum(j.cart_id is not None for j in journeys) / len(journeys)
    assert share == pytest.approx(cfg["funnel"]["A2_add_to_cart_share"], abs=0.02)


def test_carts_come_only_from_viewers_and_ids_are_unique(journeys):
    ids = [j.cart_id for j in journeys if j.cart_id is not None]
    assert len(ids) == len(set(ids))
    for j in journeys:
        if j.cart_id is not None:
            assert any(e.event_name == "view_item" for e in j.events)
            assert j.cart_lines
            assert all(e.cart_id == j.cart_id for e in j.events if e.event_name in {"add_to_cart", "view_cart", "remove_from_cart"})
        else:
            assert not j.cart_lines
            assert all(e.cart_id is None for e in j.events)


def test_cart_lines_are_consistent_with_events(journeys):
    for j in journeys:
        adds = [e for e in j.events if e.event_name == "add_to_cart"]
        assert len(adds) == len(j.cart_lines)
        for line in j.cart_lines:
            assert line.quantity >= 1 and line.unit_price_at_add >= 0
            assert line.removed_at is None or line.removed_at >= line.added_at
        removes = [e for e in j.events if e.event_name == "remove_from_cart"]
        assert len(removes) == sum(line.removed_at is not None for line in j.cart_lines)


def test_product_events_use_catalog_ids(journeys):
    catalog = small_catalog()
    variants = {v.variant_id: v for p in catalog.products.values() for v in p.variants}
    for j in journeys:
        for e in j.events:
            if e.product_id is not None:
                assert e.product_id in catalog.products
            if e.variant_id is not None:
                assert e.variant_id in variants
            if e.bundle_id is not None:
                assert e.bundle_id in catalog.bundles


def test_desktop_adds_to_cart_more_than_mobile(journeys):
    rate = lambda d: np.mean([j.cart_id is not None for j in journeys if j.session.device_type == d])
    assert rate("desktop") > rate("mobile")


def test_promotion_price_applies_only_to_targeted_category_in_window(journeys):
    catalog = small_catalog()
    variants = {v.variant_id: (v, catalog.products[v.product_id]) for p in catalog.products.values() for v in p.variants}
    seen_discounted = seen_full = 0
    for j in journeys:
        local = j.session.started_at.astimezone(__import__("villwick_sim.sessions", fromlist=["PH_TIME"]).PH_TIME).date()
        in_window = date(2024, 11, 15) <= local <= date(2024, 12, 24)
        for line in j.cart_lines:
            if line.bundle_id is not None:
                continue
            variant, product = variants[line.variant_id]
            discounted = in_window and product.category_id == 1
            expected = round(variant.list_price * (0.9 if discounted else 1.0), 2)
            assert line.unit_price_at_add == expected
            seen_discounted += discounted
            seen_full += not discounted
    assert seen_discounted > 0 and seen_full > 0


def test_bundle_lines_carry_bundle_id_and_set_discount(journeys):
    catalog = small_catalog()
    bundle_lines = [(j, l) for j in journeys for l in j.cart_lines if l.bundle_id is not None]
    assert bundle_lines
    for j, line in bundle_lines:
        bundle = catalog.bundles[line.bundle_id]
        variant = next(v for p in catalog.products.values() for v in p.variants if v.variant_id == line.variant_id)
        assert variant.product_id in bundle.product_ids
        assert line.unit_price_at_add == round(variant.list_price * (1 - bundle.discount_pct), 2)


def test_popular_tier_is_viewed_more_than_signature(journeys):
    catalog = small_catalog()
    counts = Counter(catalog.products[e.product_id].price_tier
                     for j in journeys for e in j.events if e.event_name == "view_item" and e.product_id)
    per_product = {t: counts[t] / sum(p.price_tier == t for p in catalog.products.values()) for t in counts}
    assert per_product["Entry"] > per_product["Signature"]


def test_popularity_is_reproducible(cfg):
    a = product_popularity(cfg, small_catalog(), np.random.default_rng(5))
    b = product_popularity(cfg, small_catalog(), np.random.default_rng(5))
    assert a == b and len(a) == 12
