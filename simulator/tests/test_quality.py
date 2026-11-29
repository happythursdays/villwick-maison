import pytest

from tests.fixtures import small_catalog
from villwick_sim.config import load_assumptions
from villwick_sim.pipeline import ground_truth, simulate


@pytest.fixture(scope="module")
def sim():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "baseline"
    return simulate(cfg, small_catalog(), [], 13)


def test_bot_share_matches_assumption(sim):
    share = len(sim.quality.bot_session_ids) / len(sim.journeys)
    assert share == pytest.approx(sim.cfg["data_quality"]["A24_bot_or_test_session_share"], abs=0.002)
    assert len(sim.journeys) == 100000 + len(sim.quality.bot_session_ids)


def test_bots_look_like_bots(sim):
    bots = [j for j in sim.journeys if j.outcome == "bot"]
    assert len(bots) == len(sim.quality.bot_session_ids)
    for j in bots:
        assert j.cart_id is None and j.customer_id is None
        assert j.session.traffic_source in {"(not set)", "direct", "referral"}
        assert len(j.events) >= 15
        span = (j.events[-1].event_timestamp - j.events[0].event_timestamp).total_seconds()
        assert span / len(j.events) <= 3                    # far faster than a person


def test_sessions_are_in_start_order(sim):
    starts = [j.session.started_at for j in sim.journeys]
    assert starts == sorted(starts)


def test_event_noise_counts_match_assumption(sim):
    events = sum(len(j.events) for j in sim.journeys if j.outcome != "bot")
    share = (sim.quality.duplicate_events + sim.quality.out_of_order_events) / events
    assert share == pytest.approx(sim.cfg["data_quality"]["A24_duplicate_or_out_of_order_event_share"], abs=0.002)
    assert sim.quality.duplicate_events > 0 and sim.quality.out_of_order_events > 0


def test_noise_never_moves_events_before_the_session_or_the_purchase_time(sim):
    orders = {o.order_id: o for o in sim.orders.orders}
    inversions = 0
    for j in sim.journeys:
        for e in j.events:
            assert e.event_timestamp >= j.session.started_at
            if e.event_name == "purchase":
                assert e.event_timestamp == orders[e.order_id].placed_at
        times = [e.event_timestamp for e in j.events]
        inversions += sum(1 for a, b in zip(times, times[1:]) if b < a)
    assert inversions > 0                                   # out-of-order events exist


def test_missing_values_are_rare_and_counted(sim):
    missing = sim.quality.missing
    assert set(missing) == {"sessions.landing_page", "customers.mobile_number", "events.properties"}
    assert all(v > 0 for v in missing.values())
    blank_landing = sum(j.session.landing_page is None for j in sim.journeys)
    assert blank_landing == missing["sessions.landing_page"]


def test_ground_truth_records_what_was_planted(sim):
    gt = ground_truth(sim)
    assert gt["seed"] == 13 and gt["planted"]["P4_aspirational_product_ids"] == sim.aspirational_product_ids
    assert gt["data_quality"]["bot_session_count"] == len(gt["data_quality"]["bot_session_ids"])
    assert gt["totals"]["orders"] == len(sim.orders.orders)
    import json
    json.dumps(gt, default=str)                             # must be writable as JSON


def test_same_seed_same_simulation():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "dev"
    a, b = simulate(cfg, small_catalog(), [], 5), simulate(cfg, small_catalog(), [], 5)
    assert [(e.event_name, e.event_timestamp) for j in a.journeys for e in j.events] == \
           [(e.event_name, e.event_timestamp) for j in b.journeys for e in j.events]
    assert [o.order_total for o in a.orders.orders] == [o.order_total for o in b.orders.orders]
    c = simulate(cfg, small_catalog(), [], 6)
    assert [o.order_total for o in a.orders.orders] != [o.order_total for o in c.orders.orders]
