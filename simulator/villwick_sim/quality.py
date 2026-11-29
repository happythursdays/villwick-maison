"""Realistic data problems (assumption A24; spec section 9, "Making the data non-trivial").

- Bot or internal-test sessions: extra sessions that click very fast, never add to
  cart, and mostly arrive with no usable source. The analysis has to find and drop them.
- Duplicate and out-of-order events: a small share of events is repeated or stamped
  earlier than the event before it.
- Missing optional fields: a few landing pages, mobile numbers and event properties are blank.

Every injected problem is counted and, for bots, listed in the report so the
ground-truth file can say exactly what the analysis should recover.
"""

from __future__ import annotations

import copy
import dataclasses
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import numpy as np

from .browse import EventRecord, Journey
from .catalog import Catalog
from .checkout import CheckoutState
from .demand import window_days
from .orders import window_end
from .sessions import PH_TIME, SessionRecord, _uuid4


@dataclass
class QualityReport:
    bot_session_ids: list = field(default_factory=list)
    duplicate_events: int = 0
    out_of_order_events: int = 0
    missing: dict = field(default_factory=dict)


def inject_bots(cfg: dict, catalog: Catalog, n_legit: int, rng: np.random.Generator) -> list[Journey]:
    """Create bot sessions so that they are A24 of all sessions."""
    dq = cfg["data_quality"]
    share = dq["A24_bot_or_test_session_share"]
    n_bots = int(round(n_legit * share / (1 - share)))
    first = window_days(cfg)[0]
    start = datetime(first.year, first.month, first.day, tzinfo=PH_TIME).astimezone(window_end(cfg).tzinfo)
    span = (window_end(cfg) - start).total_seconds()
    product_ids = catalog.product_ids
    bot_ids: list = []
    journeys: list[Journey] = []
    for _ in range(n_bots):
        if bot_ids and rng.random() < dq["bot_reuse_share"]:
            anon = bot_ids[int(rng.integers(len(bot_ids)))]
        else:
            anon = _uuid4(rng)
            bot_ids.append(anon)
        started = start + timedelta(seconds=float(rng.uniform(0, span - 600)))
        source = str(rng.choice(["(not set)", "direct", "referral"], p=[0.5, 0.4, 0.1]))
        session = SessionRecord(
            session_id=_uuid4(rng), anonymous_id=anon, started_at=started.replace(microsecond=0),
            device_type="desktop" if rng.random() < 0.7 else "mobile", traffic_source=source,
            landing_page="/products", is_new_visitor=True, visitor_index=-1)
        journey = Journey(session)
        t = session.started_at
        n_events = int(rng.integers(dq["bot_events"]["min"], dq["bot_events"]["max"] + 1))
        for k in range(n_events):
            if k:
                t = t + timedelta(seconds=int(rng.integers(0, dq["bot_gap_seconds_max"] + 1)))
            kind = ("page_view", "view_item_list", "select_item", "view_item")[int(rng.integers(4))]
            pid = product_ids[int(rng.integers(len(product_ids)))] if kind in ("select_item", "view_item") else None
            journey.events.append(EventRecord(session.session_id, anon, kind, t, product_id=pid,
                                              properties={"page": "/products"} if kind == "page_view" else None))
        journey.t_end = t
        journey.outcome = "bot"
        journeys.append(journey)
    return journeys


def add_event_noise(cfg: dict, journeys: list[Journey], report: QualityReport,
                    rng: np.random.Generator) -> None:
    """Repeat some events and stamp others earlier than the event before them."""
    dq = cfg["data_quality"]
    share = dq["A24_duplicate_or_out_of_order_event_share"]
    for j in journeys:
        if j.outcome == "bot" or len(j.events) < 2:
            continue
        out: list[EventRecord] = []
        for i, e in enumerate(j.events):
            out.append(e)
            if i == 0 or e.event_name == "purchase" or rng.random() >= share:
                continue
            if rng.random() < dq["out_of_order_share_of_noise"]:
                gap = dq["out_of_order_seconds"]
                earlier = j.events[i - 1].event_timestamp - timedelta(seconds=int(rng.integers(gap["min"], gap["max"] + 1)))
                earlier = max(earlier, j.session.started_at)
                if earlier < e.event_timestamp:
                    e.event_timestamp = earlier
                    report.out_of_order_events += 1
            else:
                twin = copy.copy(e)
                if rng.random() >= dq["duplicate_same_timestamp_share"]:
                    twin.event_timestamp = e.event_timestamp + timedelta(seconds=1)
                out.append(twin)
                report.duplicate_events += 1
        j.events = out
        j.t_end = max(j.t_end, max(e.event_timestamp for e in out))


def blank_optional_fields(cfg: dict, journeys: list[Journey], state: CheckoutState, report: QualityReport,
                          rng: np.random.Generator) -> None:
    """Blank a few optional values: landing pages, mobile numbers and event properties."""
    share = cfg["data_quality"]["A24_missing_optional_field_share"]
    counts = {"sessions.landing_page": 0, "customers.mobile_number": 0, "events.properties": 0}
    for j in journeys:
        if rng.random() < share:
            j.session = dataclasses.replace(j.session, landing_page=None)
            counts["sessions.landing_page"] += 1
        for e in j.events:
            if e.properties is not None and rng.random() < share:
                e.properties = None
                counts["events.properties"] += 1
    for c in state.customers:
        if rng.random() < share:
            c.mobile_number = None
            counts["customers.mobile_number"] += 1
    report.missing = counts
