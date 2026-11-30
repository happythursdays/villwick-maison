"""Session generator.

Turns the daily session counts from demand.py into session records: start
time, device, traffic source, landing page, and whether the visitor is new or
returning. A returning visitor reuses an earlier anonymous_id, which is how
repeat visits and cart recovery are linked later.

Time zones: the simulation runs on Philippine local days (UTC+8, no daylight
saving). Hours are drawn in local time and every timestamp is stored in UTC,
as the database expects.

Hidden shopper types are kept on the visitor, not on the session. They drive
the behavior model and are written only to ground_truth.json, never to the
database.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import numpy as np

from .demand import DayDemand

PH_TIME = timezone(timedelta(hours=8))


@dataclass(frozen=True)
class Visitor:
    """A browser that may visit more than once."""

    anonymous_id: uuid.UUID
    device_type: str
    shopper_type: str            # hidden: ground truth only


@dataclass(frozen=True)
class SessionRecord:
    """One visit. Matches app.sessions, plus visitor_index for internal use."""

    session_id: uuid.UUID
    anonymous_id: uuid.UUID
    started_at: datetime         # UTC
    device_type: str
    traffic_source: str
    landing_page: str
    is_new_visitor: bool
    visitor_index: int           # position in the visitors list; not stored in the database
    utm_campaign: str | None = None
    data_origin: str = "synthetic"


def _uuid4(rng: np.random.Generator) -> uuid.UUID:
    """A version 4 UUID drawn from the seeded generator, so runs repeat."""
    return uuid.UUID(bytes=rng.bytes(16), version=4)


def _pick(rng: np.random.Generator, mix: dict, size: int) -> np.ndarray:
    keys = list(mix)
    probs = np.array([mix[k] for k in keys], dtype=float)
    return np.array(keys, dtype=object)[rng.choice(len(keys), size=size, p=probs / probs.sum())]


def _campaign(vis: dict, source: str, draw: float, rng: np.random.Generator) -> str | None:
    """Paid and social visits usually carry a campaign tag; the rest do not."""
    names = vis["utm_campaigns"].get(source)
    if not names or draw >= vis["utm_tagged_share"]:
        return None
    return names[int(rng.integers(len(names)))]


def generate_sessions(
    cfg: dict,
    days: list[DayDemand],
    rng: np.random.Generator,
) -> tuple[list[SessionRecord], list[Visitor]]:
    """Create every session in the window. Returns (sessions, visitors)."""
    vis = cfg["visitors"]
    hour_weights = np.array(vis["hour_of_day_weights_local"], dtype=float)
    hour_weights /= hour_weights.sum()

    visitors: list[Visitor] = []
    sessions: list[SessionRecord] = []
    capacity = sum(d.sessions for d in days)
    base_weight = np.zeros(capacity)             # how likely each visitor is to come back (by shopper type)
    is_gift = np.zeros(capacity, dtype=bool)
    return_weight = vis["returning_weight_by_shopper_type"]
    # Decoy D1: returning visitors mostly arrive as 'direct'. They also buy more, so 'direct'
    # looks like a strong channel although the channel itself has no effect. New visitors get
    # a mix with less 'direct', so the overall traffic mix still matches A18.
    mix = vis["A18_traffic_source_mix"]
    q, r = vis["D1_returning_direct_share"], vis["A19_returning_visitor_share"]
    new_direct = max(0.0, (mix["direct"] - r * (q + (1 - q) * mix["direct"])) / (1 - r))
    new_visitor_mix = {k: (new_direct if k == "direct" else v * (1 - new_direct) / (1 - mix["direct"]))
                       for k, v in mix.items()}

    for day in days:
        n = day.sessions
        if n == 0:
            continue

        hours = rng.choice(24, size=n, p=hour_weights)
        minutes = rng.integers(0, 60, size=n)
        seconds = rng.integers(0, 60, size=n)
        order = np.lexsort((seconds, minutes, hours))       # earliest first within the day
        hours, minutes, seconds = hours[order], minutes[order], seconds[order]

        devices = _pick(rng, vis["A17_device_mix"], n)
        sources = _pick(rng, vis["A18_traffic_source_mix"], n)
        new_sources = _pick(rng, new_visitor_mix, n)
        direct_draw = rng.random(n)
        landings = _pick(rng, vis["landing_page_mix"], n)
        shopper_types = _pick(rng, vis["A19_shopper_types"], n)

        # Returning visitors come from the pool as it stood at the start of the day.
        pool_size = len(visitors)
        returning = (rng.random(n) < vis["A19_returning_visitor_share"]) if pool_size else np.zeros(n, bool)
        if pool_size:
            w = base_weight[:pool_size].copy()
            if day.day.month in vis["occasion_months"]:
                w[is_gift[:pool_size]] *= vis["gift_occasion_boost"]       # gift shoppers return around occasions
            picks = rng.choice(pool_size, size=n, p=w / w.sum())
        else:
            picks = np.zeros(n, dtype=int)
        keep_device = rng.random(n) < vis["returning_same_device_share"]
        campaigns = rng.random(n)

        for i in range(n):
            if returning[i]:
                index = int(picks[i])
                visitor = visitors[index]
                device = visitor.device_type if keep_device[i] else str(devices[i])
                is_new = False
                source = "direct" if direct_draw[i] < vis["D1_returning_direct_share"] else str(sources[i])
            else:
                visitor = Visitor(_uuid4(rng), str(devices[i]), str(shopper_types[i]))
                visitors.append(visitor)
                index = len(visitors) - 1
                base_weight[index] = return_weight[visitor.shopper_type]
                is_gift[index] = visitor.shopper_type == "gift_or_occasion"
                device = visitor.device_type
                is_new = True
                source = str(new_sources[i])

            local = datetime(day.day.year, day.day.month, day.day.day,
                             int(hours[i]), int(minutes[i]), int(seconds[i]), tzinfo=PH_TIME)
            sessions.append(SessionRecord(
                session_id=_uuid4(rng),
                anonymous_id=visitor.anonymous_id,
                started_at=local.astimezone(timezone.utc),
                device_type=device,
                traffic_source=source,
                landing_page=str(landings[i]),
                is_new_visitor=is_new,
                visitor_index=index,
                utm_campaign=_campaign(vis, source, float(campaigns[i]), rng),
            ))

    return sessions, visitors
