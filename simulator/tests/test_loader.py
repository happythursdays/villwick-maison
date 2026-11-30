"""Loader tests against a real Postgres that has the migrations applied.

They run only when TEST_DATABASE_URL is set (use a local or scratch database, never the real project):

    $env:TEST_DATABASE_URL = "postgresql://postgres:password@localhost:5432/villwick"
"""

import os
import uuid

import pytest

psycopg = pytest.importorskip("psycopg")
URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")

from villwick_sim.catalog import load_catalog, load_metal_prices, load_promotions
from villwick_sim.config import load_assumptions
from villwick_sim.export import TABLE_COLUMNS, write_csv
from villwick_sim.loader import LoadError, delete_synthetic, format_size_report, load_all, size_report
from villwick_sim.pipeline import simulate


@pytest.fixture(scope="module")
def conn():
    with psycopg.connect(URL) as c:
        yield c
        c.rollback()
        delete_synthetic(c)
        c.execute("delete from app.customers where email like 'loader.test.%'")
        c.commit()


@pytest.fixture(scope="module")
def built(conn, tmp_path_factory):
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "dev"
    sim = simulate(cfg, load_catalog(conn), load_promotions(conn), 99, load_metal_prices(conn))
    folder = tmp_path_factory.mktemp("load")
    write_csv(sim, folder)
    return sim, folder


def count(conn, table):
    return conn.execute(f"select count(*) from app.{table}").fetchone()[0]


def test_every_row_passes_the_database_constraints(conn, built):
    sim, folder = built
    loaded = load_all(conn, folder)
    assert loaded["orders"] == len(sim.orders.orders) == count(conn, "orders")
    assert loaded["events"] == sum(len(j.events) for j in sim.journeys) == count(conn, "events")


def test_rerun_replaces_and_does_not_duplicate(conn, built):
    _, folder = built
    before = {t: count(conn, t) for t in TABLE_COLUMNS}
    load_all(conn, folder)
    assert {t: count(conn, t) for t in TABLE_COLUMNS} == before


def test_rerun_leaves_tester_rows_alone(conn, built):
    _, folder = built
    tester = uuid.uuid4()
    conn.execute("""insert into app.customers (customer_id, email, first_name, last_name, age_confirmed_at, data_origin)
                    values (%s, 'loader.test.tester@example.com', 'Tess', 'Ter', now(), 'tester')""", (tester,))
    conn.commit()
    load_all(conn, folder)
    assert conn.execute("select count(*) from app.customers where customer_id = %s", (tester,)).fetchone()[0] == 1


def test_a_rejected_row_keeps_nothing_and_names_the_table(conn, built, tmp_path):
    _, folder = built
    before = {t: count(conn, t) for t in TABLE_COLUMNS}
    bad = tmp_path / "bad"
    bad.mkdir()
    for table in TABLE_COLUMNS:
        (bad / f"{table}.csv").write_bytes((folder / f"{table}.csv").read_bytes())
    lines = (bad / "orders.csv").read_text(encoding="utf-8").splitlines()
    header = lines[0].split(",")
    row = lines[1].split(",")
    row[header.index("order_total")] = "-5"                   # violates the non-negative check
    lines[1] = ",".join(row)
    (bad / "orders.csv").write_text("\n".join(lines) + "\n", encoding="utf-8")
    with pytest.raises(LoadError, match="orders"):
        load_all(conn, bad)
    assert {t: count(conn, t) for t in TABLE_COLUMNS} == before


def test_new_rows_from_the_site_do_not_collide_with_loaded_ids(conn, built):
    _, folder = built
    load_all(conn, folder)
    new_id = conn.execute("""insert into app.banners (placement, headline, position, start_date, end_date)
                             values ('promo_slot', 'x', 9, '2026-01-01', '2026-01-02') returning banner_id""").fetchone()[0]
    assert new_id > max(r[0] for r in conn.execute("select banner_id from app.banners where banner_id <> %s", (new_id,)))
    conn.rollback()


def test_size_report_lists_every_table(conn, built):
    sim, _ = built
    report = size_report(conn, len(sim.journeys))
    assert [r[0] for r in report] == list(TABLE_COLUMNS)
    text = format_size_report(report)
    assert "events" in text and "Extrapolated total" in text
