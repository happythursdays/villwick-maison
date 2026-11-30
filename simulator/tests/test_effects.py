"""Planted effects and reference tables from the last slice: wishlist sign-up, P3, P8/P9 in orders, P13, P14, banners, consent."""

from datetime import date

import numpy as np
import pytest

from tests.fixtures import metal_series, priced_catalog
from villwick_sim.config import load_assumptions
from villwick_sim.pipeline import ground_truth, simulate
from villwick_sim.sessions import PH_TIME


@pytest.fixture(scope="module")
def sim():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "test"
    return simulate(cfg, priced_catalog(), [], 7, metal_series())


def humans(sim):
    bots = set(sim.quality.bot_session_ids)
    return [j for j in sim.journeys if j.session.session_id not in bots]


def test_guests_who_tap_the_wishlist_heart_register_and_get_a_row(sim):
    customers = {c.customer_id: c for c in sim.state.customers}
    rows = {(w.customer_id, w.product_id): w for w in sim.wishlist}
    found = 0
    for j in humans(sim):
        names = [(e.event_name, (e.properties or {}).get("reason")) for e in j.events]
        if ("sign_up", "wishlist") not in names:
            continue
        found += 1
        i = names.index(("sign_up", "wishlist"))
        assert "signin_prompted" in [n for n, _ in names[:i]]              # properties may be blanked by the quality step
        adds = [e for e in j.events[i:] if e.event_name == "add_to_wishlist"]
        assert adds and (adds[0].customer_id, adds[0].product_id) in rows
        assert adds[0].customer_id in customers
        assert all(e.customer_id is None for e in j.events[:i - 1] if e.event_name != "signin_prompted")
    assert found > 20


def test_some_guests_close_the_wishlist_prompt_without_registering(sim):
    declined = [j for j in humans(sim) if any((e.properties or {}).get("reason") == "wishlist"
                                              and e.event_name == "signin_prompted" for e in j.events)
                and not any(e.event_name == "sign_up" for e in j.events)]
    assert declined


def test_rings_abandon_more_at_the_shipping_step(sim):
    begun = [j for j in humans(sim) if j.checkout is not None]
    rate = lambda ring: np.mean([j.outcome == "abandoned_shipping" for j in begun if j.has_ring == ring])
    assert rate(True) > rate(False) + 0.10


def test_order_lines_carry_the_price_and_cost_in_force_on_the_day(sim):
    book = sim.catalog.price_book
    variants = {v.variant_id: v for p in sim.catalog.products.values() for v in p.variants}
    seen_changed_price = False
    for o in sim.orders.orders:
        day = o.placed_at.astimezone(PH_TIME).date()
        for i in o.items:
            v = variants[i.variant_id]
            assert float(i.unit_cost) == pytest.approx(book.unit_cost(v, day), abs=1.0)
            if float(i.unit_list_price) != v.list_price:
                seen_changed_price = True
    assert seen_changed_price                      # early orders were sold at older prices


def test_price_changes_are_in_the_output_and_match_the_book(sim):
    assert sim.price_changes and sim.price_changes == sim.catalog.price_book.changes
    assert len(sim.price_changes) == len({(c.variant_id, c.effective_date) for c in sim.price_changes})


def test_traffic_bumps_before_an_announced_increase(sim):
    per_day = {}
    for j in humans(sim):
        d = j.session.started_at.astimezone(PH_TIME).date()
        per_day[d] = per_day.get(d, 0) + 1
    before, after = [], []
    for eff in sim.catalog.price_book.increase_dates:
        before += [per_day.get(date.fromordinal(eff.toordinal() - k), 0) for k in range(1, 8)]
        after += [per_day.get(date.fromordinal(eff.toordinal() + k), 0) for k in range(0, 7)]
    assert np.mean(before) > np.mean(after)


def test_decoy_direct_traffic_is_mostly_returning_visitors(sim):
    people = humans(sim)
    direct = [j for j in people if j.session.traffic_source == "direct"]
    other = [j for j in people if j.session.traffic_source not in ("direct", "(not set)")]
    share = lambda js: np.mean([not j.session.is_new_visitor for j in js])
    assert share(direct) > 2 * share(other)
    overall = np.mean([j.session.traffic_source == "direct" for j in people])
    assert overall == pytest.approx(load_assumptions()["visitors"]["A18_traffic_source_mix"]["direct"], abs=0.04)


def test_banners_follow_the_promotion_calendar():
    from villwick_sim.demand import Promotion
    from villwick_sim.extras import make_banners
    cfg = load_assumptions()
    promos = [Promotion(1, date(2025, 2, 1), date(2025, 2, 14), 0.1, name="Valentine's"),
              Promotion(2, date(2025, 5, 1), date(2025, 5, 11), 0.0, name="Mother's Day")]
    banners = make_banners(cfg, promos)
    assert len(banners) == 3 + 2 * len(promos)
    assert {b.placement for b in banners} == {"hero_carousel", "promo_slot"}
    assert all(b.end_date >= b.start_date and b.headline for b in banners)
    assert len({b.banner_id for b in banners}) == len(banners)
    assert {b.promotion_id for b in banners if b.promotion_id} == {1, 2}


def test_consent_log_has_terms_privacy_and_marketing_for_every_customer(sim):
    by_customer = {}
    for row in sim.consent_log:
        by_customer.setdefault(row.customer_id, []).append(row)
    assert set(by_customer) == {c.customer_id for c in sim.state.customers}
    created = {c.customer_id: c.created_at for c in sim.state.customers}
    for cid, rows in by_customer.items():
        assert sorted(r.consent_type for r in rows) == ["marketing", "privacy", "terms"]
        assert all(r.accepted for r in rows if r.consent_type != "marketing")
        assert all(r.recorded_at >= created[cid] for r in rows)
    opt_in = np.mean([r.accepted for r in sim.consent_log if r.consent_type == "marketing"])
    assert opt_in == pytest.approx(load_assumptions()["consent"]["marketing_opt_in_share"], abs=0.08)


def test_ground_truth_lists_every_planted_effect(sim):
    planted = ground_truth(sim)["planted"]
    for key in ("P3_ring_shipping", "P8_margin_squeeze", "P9_announced_increase_dates", "P13_decoys", "P14_weak_effects"):
        assert planted[key]
    assert ground_truth(sim)["totals"]["price_changes"] == len(sim.price_changes)


def test_same_seed_gives_same_price_history():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "dev"
    a = simulate(cfg, priced_catalog(), [], 3, metal_series())
    b = simulate(cfg, priced_catalog(), [], 3, metal_series())
    assert a.price_changes == b.price_changes
    assert [o.total for o in a.orders.orders] == [o.total for o in b.orders.orders] if hasattr(a.orders.orders[0], "total") else True
