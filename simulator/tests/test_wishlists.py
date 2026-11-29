import numpy as np
import pytest

from tests.fixtures import small_catalog
from villwick_sim.config import load_assumptions
from villwick_sim.pipeline import simulate


@pytest.fixture(scope="module")
def sim():
    cfg = load_assumptions()
    cfg["volume"]["tier"] = "baseline"
    return simulate(cfg, small_catalog(), [], 11)


def test_wishlist_events_match_rows(sim):
    adds = [e for j in sim.journeys for e in j.events if e.event_name == "add_to_wishlist"]
    assert adds
    assert len({(e.customer_id, e.product_id) for e in adds}) == len(sim.wishlist)   # repeats are tracking duplicates
    assert all(e.customer_id is not None and e.product_id is not None for e in adds)
    keys = [(w.customer_id, w.product_id) for w in sim.wishlist]
    assert len(keys) == len(set(keys))                      # a product is wishlisted once per customer
    assert all(w.removed_at is None or w.removed_at >= w.added_at for w in sim.wishlist)
    ids = [w.wishlist_item_id for w in sim.wishlist]
    assert len(ids) == len(set(ids))


def test_removals_have_events(sim):
    removed = [w for w in sim.wishlist if w.removed_at is not None]
    removals = [e for j in sim.journeys for e in j.events if e.event_name == "remove_from_wishlist"]
    assert len({(e.customer_id, e.product_id) for e in removals}) == len(removed)


def test_aspirational_products_are_wishlisted_heavily_but_bought_rarely(sim):
    asp = set(sim.aspirational_product_ids)
    assert len(asp) == 3
    wish_share = np.mean([w.product_id in asp for w in sim.wishlist])
    bought = [i.product_id for o in sim.orders.orders for i in o.items]
    bought_share = np.mean([p in asp for p in bought])
    assert wish_share > 0.3                                 # 3 of 12 products would be 0.25 by chance
    assert bought_share < wish_share / 2


def test_wishlist_events_keep_time_order_within_the_session(sim):
    for j in sim.journeys:
        if any(e.event_name in {"add_to_wishlist", "remove_from_wishlist"} for e in j.events) and j.outcome != "bot":
            assert j.t_end >= max(e.event_timestamp for e in j.events)
