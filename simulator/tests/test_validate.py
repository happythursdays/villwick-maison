import json
from decimal import Decimal

import pytest

from tests.fixtures import small_catalog
from villwick_sim.config import load_assumptions
from villwick_sim.pipeline import simulate
from villwick_sim.validate import output_hash, validate


def build(seed=21, tier="test"):
    cfg = load_assumptions()
    cfg["volume"]["tier"] = tier
    catalog = small_catalog()
    return simulate(cfg, catalog, [], seed), catalog


@pytest.fixture(scope="module")
def good():
    sim, catalog = build()
    return sim, catalog, validate(sim, catalog, [])


def group_failures(report, prefix):
    return [c for c in report.failures if c.group.startswith(prefix)]


def test_a_clean_simulation_passes_integrity_time_order_and_privacy(good):
    _, _, report = good
    for group in ("Integrity", "Time order", "Privacy"):
        assert not group_failures(report, group), [c.name for c in group_failures(report, group)]


def test_report_lists_every_group_and_unbuilt_effects(good):
    _, _, report = good
    groups = {c.group.split(" (")[0] for c in report.checks}
    assert {"Integrity", "Time order", "Funnel", "Shape", "Planted patterns", "Privacy", "Volumes"} <= groups
    todo = {c.name for c in report.checks if c.status == "not_implemented"}
    assert any(n.startswith("P8") for n in todo) and any(n.startswith("P9") for n in todo)   # no metal prices given
    assert not any(n.startswith(("P3", "P13", "P14")) for n in todo)
    assert report.counts()["pass"] > 20


def test_report_is_plain_data(good):
    _, _, report = good
    data = json.loads(json.dumps(report.to_dict()))
    assert data["counts"] == report.counts() and data["ok"] == report.ok
    text = report.text()
    assert "Integrity" in text and "[PASS]" in text


def test_a_broken_total_is_caught():
    sim, catalog = build(seed=22, tier="dev")
    order = sim.orders.orders[0]
    order.order_total += Decimal("1.00")
    report = validate(sim, catalog, [])
    names = {c.name for c in report.failures}
    assert "order totals reconcile with their lines" in names and not report.ok


def test_an_orphan_key_is_caught():
    sim, catalog = build(seed=23, tier="dev")
    sim.orders.orders[0].customer_id = "not-a-customer"
    report = validate(sim, catalog, [])
    assert any(c.name.startswith("orders point to existing") for c in report.failures)


def test_a_misordered_lifecycle_is_caught():
    sim, catalog = build(seed=24, tier="dev")
    order = next(o for o in sim.orders.orders if o.shipped_at and o.delivered_at)
    order.delivered_at, order.shipped_at = order.shipped_at, order.delivered_at
    report = validate(sim, catalog, [])
    assert any(c.name.startswith("cart <= checkout") for c in report.failures)


def test_a_real_looking_email_is_caught():
    sim, catalog = build(seed=25, tier="dev")
    sim.state.customers[0].email = "someone@gmail.com"
    report = validate(sim, catalog, [])
    assert any("example.com" in c.name for c in report.failures)


def test_an_event_outside_its_session_is_caught():
    sim, catalog = build(seed=26, tier="dev")
    journey = next(j for j in sim.journeys if j.outcome != "bot")
    journey.events[-1].event_timestamp = journey.session.started_at.replace(year=2000)
    report = validate(sim, catalog, [])
    assert any(c.name.startswith("events fall between") for c in report.failures)


def test_determinism_check_and_hash():
    sim, catalog = build(seed=27, tier="dev")
    again = lambda: build(seed=27, tier="dev")[0]
    report = validate(sim, catalog, [], determinism_rerun=again)
    det = [c for c in report.checks if c.group == "Determinism"]
    assert det and det[0].status == "pass"
    assert output_hash(sim) == output_hash(again())
    assert output_hash(sim) != output_hash(build(seed=28, tier="dev")[0])
