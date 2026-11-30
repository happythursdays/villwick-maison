"""The analytics views must reproduce what the simulator knows (M5).

Runs only when TEST_DATABASE_URL points at a scratch Postgres that has migrations 0001 to 0009
applied (never the real project). The test applies 0010 and 0011 itself, loads the dev tier, and
compares each view with numbers computed straight from the simulation objects:

    $env:TEST_DATABASE_URL = "postgresql://postgres:password@localhost:5432/villwick"
"""

import os
from collections import Counter
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

import pytest

psycopg = pytest.importorskip("psycopg")
URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")

from villwick_sim.catalog import load_catalog, load_metal_prices, load_promotions
from villwick_sim.config import load_assumptions
from villwick_sim.export import write_csv
from villwick_sim.loader import delete_synthetic, load_all
from villwick_sim.pipeline import simulate

REPO = Path(__file__).resolve().parents[2]
MIGRATIONS = REPO / "supabase" / "migrations"
CHECKS = REPO / "supabase" / "tests" / "analytics_checks.sql"
RECOGNIZED = ("completed", "refunded")


@pytest.fixture(scope="module")
def conn():
    with psycopg.connect(URL) as c:
        for name in ("0010_analytics_dimensions.sql", "0011_analytics_facts.sql"):
            c.execute((MIGRATIONS / name).read_text(encoding="utf-8"))
        c.commit()
        yield c
        c.rollback()
        delete_synthetic(c)
        c.commit()


@pytest.fixture(scope="module")
def sim(conn, tmp_path_factory):
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "dev"
    simulation = simulate(cfg, load_catalog(conn), load_promotions(conn), 99, load_metal_prices(conn))
    folder = tmp_path_factory.mktemp("views")
    write_csv(simulation, folder)
    load_all(conn, folder)
    return simulation


def one(conn, sql):
    return conn.execute(sql).fetchone()[0]


def test_every_check_in_the_sql_file_passes(conn, sim):
    text = CHECKS.read_text(encoding="utf-8").split("-- Verdict")[0]
    rows = conn.execute(text).fetchall()
    assert len(rows) >= 50
    failing = [(r[0], r[1], r[2]) for r in rows if r[2] != 0]
    assert failing == []


def test_bot_rule_finds_exactly_the_injected_bots(conn, sim):
    truth = {str(j.session.session_id) for j in sim.journeys if j.outcome == "bot"}
    flagged = {r[0] for r in conn.execute("select session_id::text from analytics.fact_sessions where is_bot_suspect")}
    assert truth, "the dev tier should contain bot sessions"
    assert flagged == truth


def test_order_counts_by_status(conn, sim):
    expected = Counter(o.order_status for o in sim.orders.orders)
    got = dict(conn.execute("select order_status, count(*) from analytics.fact_orders group by 1").fetchall())
    assert got == dict(expected)
    assert one(conn, "select count(*) from analytics.fact_orders where is_completed") == expected["completed"]


def test_net_sales_cogs_and_margin_match_the_simulation(conn, sim):
    net = Decimal(0)
    cogs = Decimal(0)
    refunds = Decimal(0)
    for o in sim.orders.orders:
        if o.order_status not in RECOGNIZED:
            continue
        by_item = {r.order_item_id: r for r in o.returns}
        for i in o.items:
            r = by_item.get(i.order_item_id)
            refund = (r.refund_amount or Decimal(0)) if r else Decimal(0)
            restocked = r.quantity if (r and r.refund_amount is not None and r.restocked) else 0
            net += i.line_net_total - refund
            cogs += i.quantity * i.unit_cost - restocked * i.unit_cost
            refunds += refund
    row = conn.execute("select sum(net_sales), sum(cogs), sum(gross_margin), sum(refund_amount) "
                       "from analytics.fact_order_items").fetchone()
    assert row[0] == net
    assert row[1] == cogs
    assert row[2] == net - cogs
    # refunds on pending orders are impossible, so recognized refunds are all refunds
    assert row[3] == refunds


def test_shipping_and_tax_follow_completed_orders_only(conn, sim):
    completed = [o for o in sim.orders.orders if o.order_status == "completed"]
    row = conn.execute("select sum(shipping_revenue), sum(tax_collected) from analytics.fact_orders").fetchone()
    assert row[0] == sum((o.shipping_fee for o in completed), Decimal(0))
    assert row[1] == sum((o.tax for o in completed), Decimal(0))


def test_revenue_is_dated_by_delivery_not_order(conn, sim):
    # An order placed in one local month and delivered in the next lands in the later month.
    cross = conn.execute(
        "select count(*) from analytics.fact_order_items "
        "where revenue_state = 'recognized' and date_trunc('month', placed_date) <> date_trunc('month', delivered_date)"
    ).fetchone()[0]
    assert cross > 0
    assert one(conn, "select count(*) from analytics.fact_order_items where revenue_state = 'recognized' and delivered_date is null") == 0


def test_funnel_stage_counts(conn, sim):
    humans = [j for j in sim.journeys if j.outcome != "bot"]
    names = [{e.event_name for e in j.events} for j in humans]
    expected = {
        "viewed_product": sum("view_item" in n for n in names),
        "added_to_cart": sum("add_to_cart" in n for n in names),
        "began_checkout": sum("begin_checkout" in n for n in names),
        "purchased": sum("purchase" in n for n in names),
    }
    for column, value in expected.items():
        got = one(conn, f"select count(*) from analytics.fact_sessions where not is_bot_suspect and {column}")
        assert got == value, column
    assert expected["purchased"] == len(sim.orders.orders)


def test_cart_abandonment_matches_carts_without_a_checkout(conn, sim):
    started = {j.checkout.cart_id for j in sim.journeys if j.checkout is not None}
    data_end = one(conn, "select data_end from analytics.data_window")
    # a cart is judged only when the 24 hours after its last activity fit inside the data
    decided = [c for c in sim.orders.carts if c.updated_at + timedelta(hours=24) <= data_end]
    assert 0 < len(decided) <= len(sim.orders.carts)
    row = conn.execute("select count(*) filter (where is_decided), count(*) filter (where abandoned_24h) "
                       "from analytics.fact_carts").fetchone()
    assert row[0] == len(decided)
    assert row[1] == sum(c.cart_id not in started for c in decided)


def test_checkout_outcomes(conn, sim):
    checkouts = [j.checkout for j in sim.journeys if j.checkout is not None]
    got = dict(conn.execute("select outcome, count(*) from analytics.fact_checkouts group by 1").fetchall())
    assert got.get("purchased", 0) == len(sim.orders.orders)
    assert sum(got.values()) == len(checkouts)


def test_customer_segments(conn, sim):
    per_customer = Counter(o.customer_id for o in sim.orders.orders if o.order_status != "cancelled")
    repeat = sum(1 for n in per_customer.values() if n > 1)
    one_time = sum(1 for n in per_customer.values() if n == 1)
    got = dict(conn.execute("select segment, count(*) from analytics.dim_customer group by 1").fetchall())
    assert got.get("repeat buyer", 0) == repeat
    assert got.get("one-time buyer", 0) == one_time
    assert sum(got.values()) == len(sim.state.customers)


def test_price_changes_and_banners_are_complete(conn, sim):
    assert one(conn, "select count(*) from analytics.fact_price_changes") == len(sim.price_changes)
    assert one(conn, "select count(*) from analytics.dim_promotion") == one(conn, "select count(*) from app.promotions")
    impressions = sum(1 for j in sim.journeys for e in j.events if e.event_name == "view_promotion")
    assert one(conn, "select sum(impressions) from analytics.fact_banner_events") == impressions
