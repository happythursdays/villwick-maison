"""Wishlists (click-path model, slice D).

Signed-in customers can wishlist a product they are viewing. The aspirational
products planted as effect P4 are wishlisted far more often than their tier
suggests, and bought rarely (browse.py lowers their cart affinity).

A guest who taps the heart is asked to sign up (checkout.py); the ones who register
leave an add_to_wishlist event that is turned into a row here.

Events: add_to_wishlist right after the product view; remove_from_wishlist at the
start of a later signed-in session. Table rows: one per add, with removed_at set
when the removal happened.
"""

from __future__ import annotations

import itertools
from dataclasses import dataclass
from datetime import datetime, timedelta

import numpy as np

from .browse import EventRecord, Journey


@dataclass
class WishlistItem:
    """One row of app.wishlist_items."""

    wishlist_item_id: int
    customer_id: object
    product_id: int
    added_at: datetime
    removed_at: datetime | None = None


def add_wishlists(cfg: dict, journeys: list[Journey], aspirational: list[int],
                  rng: np.random.Generator) -> list[WishlistItem]:
    """Add wishlist events to the journeys (in time order) and return the table rows."""
    b = cfg["behavior"]
    base = b["wishlist_prob_per_view"]
    boost = b["P4_aspirational"]["wishlist_boost"]
    aspirational_set = set(aspirational)
    ids = itertools.count(1)
    items: list[WishlistItem] = []
    active: set[tuple[object, int]] = set()
    signed_in_sessions: dict[object, list[Journey]] = {}

    for journey in journeys:
        events = journey.events
        if not events:
            continue
        out: list[EventRecord] = []
        for i, e in enumerate(events):
            out.append(e)
            if e.event_name == "add_to_wishlist" and e.customer_id is not None:
                # Left by checkout.py when a guest registered from the wishlist heart.
                items.append(WishlistItem(next(ids), e.customer_id, e.product_id, e.event_timestamp))
                active.add((e.customer_id, e.product_id))
                continue
            if e.event_name != "view_item" or e.product_id is None or e.customer_id is None:
                continue
            key = (e.customer_id, e.product_id)
            p = min(0.95, base * (boost if e.product_id in aspirational_set else 1.0))
            if key in active or rng.random() >= p:
                continue
            ts = e.event_timestamp + timedelta(seconds=1)
            if i + 1 < len(events) and events[i + 1].event_timestamp < ts:
                ts = e.event_timestamp                      # keep the order of events
            out.append(EventRecord(journey.session.session_id, journey.session.anonymous_id,
                                   "add_to_wishlist", ts, product_id=e.product_id, customer_id=e.customer_id,
                                   properties={"source": "product_page"}))
            items.append(WishlistItem(next(ids), e.customer_id, e.product_id, ts))
            active.add(key)
            if journey.t_end is None or ts > journey.t_end:
                journey.t_end = ts
        journey.events = out
        if out[0].customer_id is not None:
            signed_in_sessions.setdefault(out[0].customer_id, []).append(journey)

    # Some customers remove a product in a later signed-in session.
    for item in items:
        if rng.random() >= b["wishlist_removal_prob"]:
            continue
        later = [j for j in signed_in_sessions.get(item.customer_id, [])
                 if j.session.started_at >= item.added_at + timedelta(hours=1)]
        if not later:
            continue
        journey = later[0]
        first = journey.events[0]
        ts = first.event_timestamp + timedelta(seconds=1)
        if len(journey.events) > 1 and journey.events[1].event_timestamp < ts:
            ts = first.event_timestamp
        journey.events.insert(1, EventRecord(journey.session.session_id, journey.session.anonymous_id,
                                             "remove_from_wishlist", ts, product_id=item.product_id,
                                             customer_id=item.customer_id,
                                             properties={"source": "wishlist_page"}))
        item.removed_at = ts
        if ts > journey.t_end:
            journey.t_end = ts
    return items
