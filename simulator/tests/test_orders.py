from collections import Counter
from datetime import date, timedelta
from decimal import Decimal

import numpy as np
import pytest

from tests.fixtures import small_catalog
from villwick_sim.browse import browse_sessions
from villwick_sim.checkout import run_checkout
from villwick_sim.config import load_assumptions
from villwick_sim.demand import Promotion, daily_demand
from villwick_sim.orders import place_orders, window_end
from villwick_sim.sessions import generate_sessions

PROMOS = [Promotion(1, date(2024, 11, 15), date(2025, 6, 30), 0.10, category_ids=(1,))]
STATUSES = {"placed", "paid", "shipped", "delivered", "completed", "cancelled", "return_requested", "refunded"}


@pytest.fixture(scope="module")
def cfg():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "baseline"
    return cfg


def run(cfg, seed=3):
    catalog = small_catalog()
    days = daily_demand(cfg, np.random.default_rng(seed), promotions=PROMOS)
    sessions, visitors = generate_sessions(cfg, days, np.random.default_rng(seed + 1))
    journeys = browse_sessions(cfg, catalog, days, sessions, visitors, PROMOS, np.random.default_rng(seed + 2))
    state = run_checkout(cfg, journeys, visitors, np.random.default_rng(seed + 3))
    result = place_orders(cfg, catalog, PROMOS, journeys, state, np.random.default_rng(seed + 4))
    return journeys, state, result


@pytest.fixture(scope="module")
def built(cfg):
    return run(cfg)


def test_same_seed_gives_same_orders(cfg):
    small = dict(cfg, volume=dict(cfg["volume"], tier="dev"))
    (_, _, a), (_, _, b) = run(small), run(small)
    key = lambda r: [(o.order_id, o.order_total, o.order_status, o.placed_at) for o in r.orders]
    assert key(a) == key(b) and a.orders


def test_every_ready_journey_ends_as_ordered_or_payment_failed(built):
    journeys, _, result = built
    outcomes = Counter(j.outcome for j in journeys)
    assert "ready_to_order" not in outcomes
    assert outcomes["ordered"] == len(result.orders)
    assert outcomes["payment_failed"] > 0


def test_money_adds_up_exactly(built):
    for o in built[2].orders:
        assert o.order_total == o.subtotal_list - o.discount_total + o.shipping_fee + o.tax
        assert o.subtotal_list == sum(i.quantity * i.unit_list_price for i in o.items)
        assert o.discount_total == sum(i.quantity * i.unit_discount + i.bundle_discount for i in o.items)
        for i in o.items:
            assert i.unit_net_price == i.unit_list_price - i.unit_discount
            assert i.line_net_total == i.quantity * i.unit_net_price - i.bundle_discount
            assert i.unit_cost > 0 and i.line_net_total >= 0


def test_promotion_ids_only_on_discounted_non_bundle_lines(built):
    discounted = 0
    for o in built[2].orders:
        for i in o.items:
            if i.promotion_id is not None:
                assert i.unit_discount > 0 and i.bundle_id is None and i.promotion_id == 1
                discounted += 1
            elif i.bundle_id is None:
                assert i.unit_discount == 0
    assert discounted > 0


def test_bundle_lines_carry_bundle_discount(built):
    lines = [i for o in built[2].orders for i in o.items if i.bundle_id is not None]
    assert lines and all(i.bundle_discount > 0 and i.unit_discount == 0 for i in lines)


def test_timestamps_are_ordered_and_within_assumed_delays(built, cfg):
    as_of = window_end(cfg)
    ship, deliver = cfg["orders"]["A12_shipping_days"], cfg["orders"]["A12_delivery_days"]
    for o in built[2].orders:
        if o.shipped_at:
            days = (o.shipped_at - o.placed_at).total_seconds() / 86400
            assert ship["min"] <= days <= ship["max"]
            assert o.shipped_at <= as_of
        if o.delivered_at:
            d = deliver.get(o.shipping_region, deliver["default"])
            days = (o.delivered_at - o.shipped_at).total_seconds() / 86400
            assert d["min"] <= days <= d["max"]
        if o.completed_at and o.delivered_at:
            assert o.completed_at >= o.delivered_at
        for h in o.history[1:]:
            assert h.changed_at <= as_of


def test_status_matches_history_and_dates(built):
    for o in built[2].orders:
        assert o.history[0].status == "placed"
        assert o.order_status == o.history[-1].status and o.order_status in STATUSES
        times = [h.changed_at for h in o.history]
        assert times == sorted(times)
        if o.order_status == "cancelled":
            assert o.shipped_at is None and o.delivered_at is None
        if o.order_status == "completed" and not o.returns:
            assert o.completed_at == o.delivered_at + timedelta(hours=168)


def test_end_of_window_orders_stay_pending(built, cfg):
    orders = built[2].orders
    as_of = window_end(cfg)
    late = [o for o in orders if o.placed_at > as_of - timedelta(days=2)]
    assert late and all(o.order_status in {"placed", "paid", "shipped", "cancelled"} for o in late)
    recent = [o for o in orders if o.delivered_at and o.delivered_at > as_of - timedelta(days=7)]
    # An order only closes inside its return window when a return was requested and settled.
    assert recent and all(o.order_status in {"delivered", "return_requested"}
                          or (o.returns and o.order_status in {"completed", "refunded"}) for o in recent)


def test_cancellation_share_is_close_to_assumption(built, cfg):
    orders = built[2].orders
    share = np.mean([o.order_status == "cancelled" for o in orders])
    assert share == pytest.approx(cfg["orders"]["A21_cancellation_rate"], abs=0.015)


def test_payment_failures(built):
    journeys, _, r = built
    cfg = load_assumptions()
    # A failed attempt has no order of its own; a retry that works gets its own payment row.
    failed = [p for p in r.payments if p.status == "failed" and p.order_id is None]
    assert failed and all(p.paid_at is None and p.method != "cash_on_delivery" for p in failed)
    # Every card or e-wallet shopper tries once: either an order comes out of it, or the journey ends as payment_failed.
    dropped = sum(j.outcome == "payment_failed" for j in journeys)
    attempts = sum(o.payment_method != "cash_on_delivery" for o in r.orders) + dropped
    assert len(failed) / attempts == pytest.approx(cfg["orders"]["A21_payment_failure_rate"], abs=0.03)
    assert dropped / len(failed) == pytest.approx(1 - cfg["orders"]["payment_retry_success"], abs=0.12)


def test_one_purchase_event_per_order_and_it_comes_last(built):
    journeys, _, r = built
    by_id = {o.order_id: o for o in r.orders}
    seen = set()
    for j in journeys:
        purchases = [e for e in j.events if e.event_name == "purchase"]
        assert len(purchases) <= 1
        if purchases:
            e = purchases[0]
            o = by_id[e.order_id]
            assert e.event_timestamp == o.placed_at == j.t_end == j.events[-1].event_timestamp
            assert e.cart_id == o.cart_id and e.checkout_id == o.checkout_id and e.customer_id == o.customer_id
            seen.add(e.order_id)
    assert seen == set(by_id)


def test_returns_follow_the_window_rules(built, cfg):
    orders = built[2].orders
    returns = [(o, r) for o in orders for r in o.returns]
    assert returns
    window = timedelta(hours=cfg["orders"]["return_window_hours"])
    reasons = {"wrong_size", "defect", "not_as_described", "changed_mind", "other"}
    for o, r in returns:
        assert o.delivered_at <= r.requested_at < o.delivered_at + window
        assert r.reason_code in reasons and r.quantity >= 1
        assert r.resolved_at is None or r.resolved_at >= r.requested_at
        assert r.refund_amount is None or r.refund_amount >= 0
        if r.restocked:
            assert r.refund_amount is not None and r.reason_code != "defect"
    for o in orders:
        if o.order_status == "refunded":
            assert len(o.returns) == len(o.items)
            assert all(r.refund_amount is not None for r in o.returns)


def test_rings_are_returned_more_often(built):
    catalog = small_catalog()
    rate = {}
    for ring in (True, False):
        lines = [i for o in built[2].orders if o.delivered_at for i in o.items
                 if (catalog.category_names[catalog.products[i.product_id].category_id] == "Rings") == ring]
        returned = {r.order_item_id for o in built[2].orders for r in o.returns}
        rate[ring] = np.mean([i.order_item_id in returned for i in lines])
    assert rate[True] > rate[False]


def test_addresses_and_regions(built):
    _, state, r = built
    by_id = {a.address_id: a for a in r.addresses}
    assert len(by_id) == len(r.addresses)
    for o in r.orders:
        ship, bill = by_id[o.shipping_address_id], by_id[o.billing_address_id]
        assert ship.address_type == "shipping" and bill.address_type in {"shipping", "billing"}
        assert ship.customer_id == bill.customer_id == o.customer_id
        assert o.shipping_region == ship.region
    # Every customer gave a shipping address at registration; about half also saved a billing address.
    shipping = Counter(a.customer_id for a in r.addresses if a.address_type == "shipping")
    assert set(shipping) == {c.customer_id for c in state.customers} and set(shipping.values()) == {1}
    billing = sum(a.address_type == "billing" for a in r.addresses) / len(state.customers)
    assert billing == pytest.approx(0.5, abs=0.05)
    ncr = np.mean([o.shipping_region == "NCR" for o in r.orders])
    assert ncr == pytest.approx(0.35, abs=0.05)


def test_fraud_flags_are_rule_based_and_rare(built):
    _, state, r = built
    flagged = [o for o in r.orders if o.fraud_review_status != "none"]
    assert 0 < len(flagged) / len(r.orders) < 0.12
    for o in flagged:
        assert o.order_total >= 0 and (float(o.order_total) >= 80000 or o.shipping_address_id != o.billing_address_id)
        if o.fraud_review_status == "rejected":
            assert o.order_status == "cancelled"
    flagged_customers = {o.customer_id for o in flagged}
    assert {c.customer_id for c in state.customers if c.fraud_risk_flag} == flagged_customers


def test_carts_and_ids(built):
    journeys, _, r = built
    carts = {c.cart_id: c for c in r.carts}
    assert len(carts) == sum(j.cart_id is not None for j in journeys)
    converted = {c.cart_id for c in r.carts if c.status == "converted"}
    assert converted == {o.cart_id for o in r.orders}
    assert all(c.status in {"active", "converted", "expired"} and c.created_at <= c.updated_at for c in r.carts)
    for name in ("orders", "payments", "addresses"):
        ids = [getattr(x, name[:-1] + "_id") if name != "addresses" else x.address_id for x in getattr(r, name)]
        assert len(ids) == len(set(ids))
    items = [i.order_item_id for o in r.orders for i in o.items]
    assert len(items) == len(set(items))
