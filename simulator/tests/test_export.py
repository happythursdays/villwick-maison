import csv
import json
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from tests.fixtures import metal_series, priced_catalog
from villwick_sim.config import load_assumptions
from villwick_sim.export import TABLE_COLUMNS, format_value, table_rows, write_csv, write_ground_truth
from villwick_sim.pipeline import simulate


@pytest.fixture(scope="module")
def sim():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "dev"
    return simulate(cfg, priced_catalog(), [], 5, metal_series())


@pytest.fixture(scope="module")
def written(sim, tmp_path_factory):
    folder = tmp_path_factory.mktemp("csv")
    counts = write_csv(sim, folder)
    return folder, counts


def read(folder, table):
    with open(folder / f"{table}.csv", newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def test_format_value_rules():
    assert format_value(None) == ""
    assert format_value(True) == "true" and format_value(False) == "false"
    assert format_value(Decimal("1234.50")) == "1234.50"
    assert format_value(date(2025, 1, 1)) == "2025-01-01"
    assert format_value(datetime(2025, 1, 1, 3, 0, tzinfo=timezone.utc)) == "2025-01-01T03:00:00+00:00"
    assert format_value({"b": 1, "a": "x"}) == '{"a":"x","b":1}'
    uid = uuid.uuid4()
    assert format_value(uid) == str(uid)


def test_one_file_per_table_in_load_order(written):
    folder, counts = written
    assert list(counts) == list(TABLE_COLUMNS)
    assert {p.stem for p in folder.glob("*.csv")} == set(TABLE_COLUMNS)


def test_headers_match_the_table_columns_and_counts_match_the_simulation(sim, written):
    folder, counts = written
    for table, columns in TABLE_COLUMNS.items():
        rows = read(folder, table)
        assert list(rows[0].keys()) == list(columns)
        assert len(rows) == counts[table] > 0 or table == "returns"
    assert counts["customers"] == len(sim.state.customers)
    assert counts["sessions"] == len(sim.journeys)
    assert counts["orders"] == len(sim.orders.orders)
    assert counts["order_items"] == sum(len(o.items) for o in sim.orders.orders)
    assert counts["events"] == sum(len(j.events) for j in sim.journeys)
    assert counts["cart_items"] == sum(len(j.cart_lines) for j in sim.journeys)


def test_ids_are_unique_and_foreign_keys_resolve(written):
    folder, _ = written
    ids = {}
    for table, key in [("customers", "customer_id"), ("sessions", "session_id"), ("carts", "cart_id"),
                       ("checkout_sessions", "checkout_id"), ("orders", "order_id"), ("order_items", "order_item_id"),
                       ("cart_items", "cart_item_id"), ("events", "event_id"), ("payments", "payment_id"),
                       ("customer_addresses", "address_id")]:
        values = [r[key] for r in read(folder, table)]
        assert len(values) == len(set(values)), table
        ids[key] = set(values)
    for r in read(folder, "orders"):
        assert r["customer_id"] in ids["customer_id"] and r["cart_id"] in ids["cart_id"]
        assert r["checkout_id"] in ids["checkout_id"] and r["session_id"] in ids["session_id"]
        assert r["shipping_address_id"] in ids["address_id"] and r["billing_address_id"] in ids["address_id"]
    for r in read(folder, "events"):
        assert r["session_id"] in ids["session_id"]
        assert r["customer_id"] == "" or r["customer_id"] in ids["customer_id"]
        assert r["order_id"] == "" or r["order_id"] in ids["order_id"]
    for r in read(folder, "cart_items"):
        assert r["cart_id"] in ids["cart_id"]


def test_nulls_are_empty_fields_and_never_the_word_none(written):
    folder, _ = written
    for table in TABLE_COLUMNS:
        for row in read(folder, table)[:2000]:
            assert "None" not in row.values() and "nan" not in row.values(), table
    sessions = read(folder, "sessions")
    assert any(r["customer_id"] == "" for r in sessions) and any(r["customer_id"] for r in sessions)
    assert all(r["ended_at"] >= r["started_at"] for r in sessions if r["ended_at"])


def test_order_money_adds_up_in_the_files(written):
    folder, _ = written
    lines = {}
    for r in read(folder, "order_items"):
        lines.setdefault(r["order_id"], Decimal(0))
        lines[r["order_id"]] += Decimal(r["line_net_total"])
    for o in read(folder, "orders"):
        total = Decimal(o["subtotal_list"]) - Decimal(o["discount_total"]) + Decimal(o["shipping_fee"]) + Decimal(o["tax"])
        assert total == Decimal(o["order_total"])
        assert Decimal(o["subtotal_list"]) - Decimal(o["discount_total"]) == lines[o["order_id"]]


def test_event_properties_are_valid_json(written):
    folder, _ = written
    for r in read(folder, "events")[:3000]:
        if r["properties"]:
            assert isinstance(json.loads(r["properties"]), dict)


def test_same_seed_gives_identical_files(sim, tmp_path):
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "dev"
    again = simulate(cfg, priced_catalog(), [], 5, metal_series())
    write_csv(sim, tmp_path / "a")
    write_csv(again, tmp_path / "b")
    for table in TABLE_COLUMNS:
        assert (tmp_path / "a" / f"{table}.csv").read_bytes() == (tmp_path / "b" / f"{table}.csv").read_bytes(), table


def test_ground_truth_file_is_valid_json(sim, tmp_path):
    path = write_ground_truth(sim, tmp_path / "gt" / "ground_truth.json")
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["seed"] == 5 and "planted" in data and data["totals"]["orders"] == len(sim.orders.orders)
