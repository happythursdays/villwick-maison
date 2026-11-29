import copy
from collections import Counter

import numpy as np
import pytest

from villwick_sim.config import load_assumptions
from villwick_sim.demand import daily_demand
from villwick_sim.sessions import PH_TIME, generate_sessions


@pytest.fixture(scope="module")
def cfg():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "baseline"
    return cfg


def build(cfg, seed=1):
    days = daily_demand(cfg, np.random.default_rng(seed))
    sessions, visitors = generate_sessions(cfg, days, np.random.default_rng(seed + 1))
    return days, sessions, visitors


@pytest.fixture(scope="module")
def baseline(cfg):
    return build(cfg)


def share(counter, key):
    return counter[key] / sum(counter.values())


def test_one_session_per_demanded_session(baseline):
    days, sessions, _ = baseline
    assert len(sessions) == sum(d.sessions for d in days) == 100000


def test_each_day_gets_its_own_count_in_local_time(baseline):
    days, sessions, _ = baseline
    per_day = Counter(s.started_at.astimezone(PH_TIME).date() for s in sessions)
    for d in days[:30]:
        assert per_day[d.day] == d.sessions


def test_same_seed_repeats_and_other_seed_differs(cfg):
    a = [s.session_id for s in build(cfg, 3)[1]][:200]
    b = [s.session_id for s in build(cfg, 3)[1]][:200]
    c = [s.session_id for s in build(cfg, 4)[1]][:200]
    assert a == b and a != c


def test_session_ids_are_unique_version_4_uuids(baseline):
    _, sessions, _ = baseline
    ids = [s.session_id for s in sessions]
    assert len(set(ids)) == len(ids)
    assert all(i.version == 4 for i in ids[:100])


def test_device_mix_is_close_to_assumption(baseline, cfg):
    _, sessions, _ = baseline
    devices = Counter(s.device_type for s in sessions)
    assert share(devices, "mobile") == pytest.approx(0.60, abs=0.03)
    assert share(devices, "tablet") == pytest.approx(0.05, abs=0.02)


def test_traffic_source_mix_includes_not_set(baseline):
    _, sessions, _ = baseline
    sources = Counter(s.traffic_source for s in sessions)
    assert set(sources) == {"direct", "organic", "social", "referral", "paid", "(not set)"}
    assert share(sources, "organic") == pytest.approx(0.34, abs=0.02)
    assert share(sources, "(not set)") == pytest.approx(0.02, abs=0.01)


def test_new_and_returning_visitors(baseline):
    _, sessions, visitors = baseline
    new_share = sum(s.is_new_visitor for s in sessions) / len(sessions)
    assert 0.70 < new_share < 0.85
    assert len(visitors) == sum(s.is_new_visitor for s in sessions)


def test_returning_sessions_reuse_an_earlier_anonymous_id(baseline):
    _, sessions, _ = baseline
    seen = set()
    for s in sessions:
        if s.is_new_visitor:
            assert s.anonymous_id not in seen
            seen.add(s.anonymous_id)
        else:
            assert s.anonymous_id in seen


def test_most_returning_visitors_keep_their_device(baseline):
    _, sessions, visitors = baseline
    returning = [s for s in sessions if not s.is_new_visitor]
    kept = sum(s.device_type == visitors[s.visitor_index].device_type for s in returning)
    assert kept / len(returning) > 0.88


def test_evenings_are_busier_than_the_small_hours(baseline):
    _, sessions, _ = baseline
    hours = Counter(s.started_at.astimezone(PH_TIME).hour for s in sessions)
    assert hours[21] > hours[3] * 5


def test_timestamps_are_utc_and_sorted_within_each_day(baseline):
    _, sessions, _ = baseline
    assert all(s.started_at.utcoffset().total_seconds() == 0 for s in sessions[:500])
    by_day = {}
    for s in sessions:
        by_day.setdefault(s.started_at.astimezone(PH_TIME).date(), []).append(s.started_at)
    assert all(times == sorted(times) for times in list(by_day.values())[:60])


def test_landing_pages_and_origin_are_valid(baseline):
    _, sessions, _ = baseline
    assert {s.landing_page for s in sessions} == {"/", "/collections", "/products", "/sets"}
    assert {s.data_origin for s in sessions} == {"synthetic"}


def test_shopper_types_stay_on_the_visitor_only(baseline):
    _, sessions, visitors = baseline
    assert not hasattr(sessions[0], "shopper_type")
    types = Counter(v.shopper_type for v in visitors)
    assert share(types, "browser") == pytest.approx(0.55, abs=0.03)
