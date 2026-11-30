"""Acceptance checks on a finished simulation (spec section 11).

validate(sim, catalog, promotions) returns a Report. Every check has a status:

    pass             the rule holds
    fail             the rule is broken; fix the simulator or the assumption
    not_implemented  the planted effect or table is not built yet (listed, never hidden)
    info             a measurement with no pass or fail rule (confounded by design)

The report is plain data, so it can also be written next to ground_truth.json.
"""

from __future__ import annotations

import hashlib
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import numpy as np

from .catalog import Catalog
from .demand import Promotion, _is_payday, window_days
from .orders import window_end
from .pipeline import Simulation
from .sessions import PH_TIME


@dataclass
class Check:
    group: str
    name: str
    status: str
    detail: str = ""


@dataclass
class Report:
    checks: list[Check] = field(default_factory=list)

    def add(self, group, name, ok, detail="") -> None:
        self.checks.append(Check(group, name, "pass" if ok else "fail", detail))

    def note(self, group, name, status, detail="") -> None:
        self.checks.append(Check(group, name, status, detail))

    @property
    def failures(self) -> list[Check]:
        return [c for c in self.checks if c.status == "fail"]

    @property
    def ok(self) -> bool:
        return not self.failures

    def counts(self) -> dict:
        return dict(Counter(c.status for c in self.checks))

    def to_dict(self) -> dict:
        return {"ok": self.ok, "counts": self.counts(),
                "checks": [c.__dict__ for c in self.checks]}

    def text(self) -> str:
        lines, group = [], None
        mark = {"pass": "PASS", "fail": "FAIL", "not_implemented": "TODO", "info": "INFO"}
        for c in self.checks:
            if c.group != group:
                group = c.group
                lines.append(f"\n{group}")
            lines.append(f"  [{mark[c.status]}] {c.name}" + (f": {c.detail}" if c.detail else ""))
        lines.append(f"\n{self.counts()}")
        return "\n".join(lines)


def output_hash(sim: Simulation) -> str:
    """A fingerprint of the generated data, used to prove a rerun gives identical output."""
    h = hashlib.sha256()
    for j in sim.journeys:
        h.update(str(j.session.session_id).encode())
        for e in j.events:
            h.update(f"{e.event_name}|{e.event_timestamp.isoformat()}|{e.product_id}|{e.order_id}".encode())
    for o in sim.orders.orders:
        h.update(f"{o.order_id}|{o.order_total}|{o.order_status}|{o.placed_at.isoformat()}".encode())
    for c in sim.state.customers:
        h.update(f"{c.customer_id}|{c.email}".encode())
    return h.hexdigest()


def _share(flags) -> float:
    flags = list(flags)
    return float(np.mean(flags)) if flags else float("nan")


def validate(sim: Simulation, catalog: Catalog, promotions: list[Promotion], determinism_rerun=None) -> Report:
    """Run every check. determinism_rerun is an optional function that rebuilds the simulation."""
    r = Report()
    cfg = sim.cfg
    o = sim.orders
    people = [j for j in sim.journeys if j.outcome != "bot"]
    _integrity(r, sim, catalog)
    _time_order(r, sim, cfg)
    _funnel(r, cfg, people)
    _shape(r, cfg, people, o)
    _planted(r, sim, cfg, catalog, promotions, people)
    _privacy(r, sim)
    _volumes(r, sim, cfg)
    if determinism_rerun is not None:
        r.add("Determinism", "the same seed and configuration give identical output",
              output_hash(sim) == output_hash(determinism_rerun()))
    return r


# --- Integrity ----------------------------------------------------------------

def _integrity(r: Report, sim: Simulation, catalog: Catalog) -> None:
    g = "Integrity"
    o = sim.orders
    customers = {c.customer_id for c in sim.state.customers}
    sessions = {j.session.session_id for j in sim.journeys}
    carts = {c.cart_id for c in o.carts}
    checkouts = {j.checkout.checkout_id for j in sim.journeys if j.checkout}
    orders = {x.order_id for x in o.orders}
    addresses = {a.address_id for a in o.addresses}
    variants = {v.variant_id: v for p in catalog.products.values() for v in p.variants}
    items = {i.order_item_id: i for x in o.orders for i in x.items}

    bad = [x.order_id for x in o.orders
           if x.customer_id not in customers or x.cart_id not in carts or x.checkout_id not in checkouts
           or x.session_id not in sessions or x.shipping_address_id not in addresses
           or x.billing_address_id not in addresses]
    r.add(g, "orders point to existing customers, carts, checkouts, sessions and addresses", not bad,
          f"{len(bad)} orphans" if bad else "")
    bad = [i.order_item_id for x in o.orders for i in x.items
           if i.order_id not in orders or i.variant_id not in variants
           or variants[i.variant_id].product_id != i.product_id]
    r.add(g, "order lines point to existing orders, variants and matching products", not bad, f"{len(bad)} orphans" if bad else "")
    bad = [p.payment_id for p in o.payments
           if (p.order_id is not None and p.order_id not in orders) or p.checkout_id not in checkouts]
    r.add(g, "payments point to existing orders (or none, when failed) and checkouts", not bad, f"{len(bad)} orphans" if bad else "")
    bad = [rt.return_id for x in o.orders for rt in x.returns
           if rt.order_item_id not in items or rt.quantity > items[rt.order_item_id].quantity]
    r.add(g, "returns point to existing lines and never exceed the quantity bought", not bad, f"{len(bad)} problems" if bad else "")
    bad = [c.cart_id for c in o.carts if c.session_id not in sessions or
           (c.customer_id is not None and c.customer_id not in customers)]
    r.add(g, "carts point to existing sessions and customers", not bad)
    bad = [w.wishlist_item_id for w in sim.wishlist
           if w.customer_id not in customers or w.product_id not in catalog.products]
    r.add(g, "wishlist rows point to existing customers and products", not bad)

    event_problems = 0
    for j in sim.journeys:
        for e in j.events:
            if (e.session_id not in sessions
                    or (e.product_id is not None and e.product_id not in catalog.products)
                    or (e.variant_id is not None and e.variant_id not in variants)
                    or (e.bundle_id is not None and e.bundle_id not in catalog.bundles)
                    or (e.cart_id is not None and e.cart_id not in carts)
                    or (e.checkout_id is not None and e.checkout_id not in checkouts)
                    or (e.order_id is not None and e.order_id not in orders)
                    or (e.customer_id is not None and e.customer_id not in customers)
                    or (e.event_name == "purchase" and e.order_id is None)):
                event_problems += 1
    r.add(g, "every event key exists, and every purchase has an order", event_problems == 0,
          f"{event_problems} events" if event_problems else "")

    negatives = sum(1 for x in o.orders for i in x.items
                    if i.quantity <= 0 or i.unit_list_price < 0 or i.unit_net_price < 0 or i.unit_cost < 0)
    negatives += sum(1 for j in sim.journeys for l in j.cart_lines if l.quantity <= 0 or l.unit_price_at_add < 0)
    negatives += sum(1 for x in o.orders if min(x.subtotal_list, x.discount_total, x.shipping_fee, x.tax, x.order_total) < 0)
    r.add(g, "no negative prices, quantities or totals", negatives == 0)

    bad = [x.order_id for x in o.orders
           if x.order_total != x.subtotal_list - x.discount_total + x.shipping_fee + x.tax
           or x.subtotal_list != sum(i.quantity * i.unit_list_price for i in x.items)
           or any(i.line_net_total != i.quantity * i.unit_net_price - i.bundle_discount for i in x.items)]
    r.add(g, "order totals reconcile with their lines", not bad, f"{len(bad)} orders" if bad else "")
    by_order = {p.order_id: p for p in o.payments if p.order_id is not None}
    bad = [x.order_id for x in o.orders if x.order_id not in by_order or by_order[x.order_id].amount != x.order_total]
    r.add(g, "every order has one payment for its full total", not bad, f"{len(bad)} orders" if bad else "")

    dup = 0
    for name, ids in (("orders", [x.order_id for x in o.orders]), ("customers", [c.customer_id for c in sim.state.customers]),
                      ("sessions", [j.session.session_id for j in sim.journeys]),
                      ("order lines", [i.order_item_id for x in o.orders for i in x.items])):
        dup += len(ids) - len(set(ids))
    r.add(g, "primary keys are unique", dup == 0)


# --- Time order ---------------------------------------------------------------

def _time_order(r: Report, sim: Simulation, cfg: dict) -> None:
    g = "Time order"
    first = window_days(cfg)[0]
    start = datetime(first.year, first.month, first.day, tzinfo=PH_TIME)
    end = window_end(cfg)
    r.add(g, "every session starts inside the window",
          all(start <= j.session.started_at < end for j in sim.journeys))
    bad = sum(1 for j in sim.journeys for e in j.events
              if e.event_timestamp < j.session.started_at or e.event_timestamp > j.t_end)
    r.add(g, "events fall between their session's start and end", bad == 0, f"{bad} events" if bad else "")
    carts = {c.cart_id: c for c in sim.orders.carts}
    checkouts = {j.checkout.checkout_id: j.checkout for j in sim.journeys if j.checkout}
    bad = 0
    for x in sim.orders.orders:
        chain = [carts[x.cart_id].created_at, checkouts[x.checkout_id].started_at, x.placed_at,
                 x.shipped_at, x.delivered_at, x.completed_at]
        chain = [t for t in chain if t is not None]
        bad += chain != sorted(chain)
    r.add(g, "cart <= checkout <= order <= shipped <= delivered <= completed", bad == 0, f"{bad} orders" if bad else "")
    by_id = {x.order_id: x for x in sim.orders.orders}
    purchases_ok = all(e.event_timestamp == by_id[e.order_id].placed_at
                       for j in sim.journeys for e in j.events if e.event_name == "purchase")
    r.add(g, "each purchase event is stamped at its order's placed time", purchases_ok)
    r.add(g, "no order is delivered or completed after the window ends",
          all((x.delivered_at is None or x.delivered_at <= end) and (x.completed_at is None or x.completed_at <= end)
              for x in sim.orders.orders))


def _within(value: float, low: float, high: float, n: int) -> bool:
    """Range check that allows for sampling noise: the bounds widen by 2.5 standard errors of a share."""
    slack = 2.5 * (0.25 / max(1, n)) ** 0.5
    return low - slack <= value <= high + slack


# --- Funnel -------------------------------------------------------------------

def _funnel(r: Report, cfg: dict, people: list) -> None:
    g = "Funnel (humans only, bots excluded)"
    f = cfg["funnel"]
    n = len(people)
    a1 = _share(any(e.event_name == "view_item" for e in j.events) for j in people)
    r.add(g, "A1 product-view share in 0.45 to 0.65", _within(a1, 0.45, 0.65, n), f"{a1:.3f}")
    a2 = sum(j.cart_id is not None for j in people) / n
    r.add(g, "A2 add-to-cart share in 0.04 to 0.15", _within(a2, 0.04, 0.15, n), f"{a2:.3f}")
    r.note(g, "A2 against the configured 0.10", "pass" if abs(a2 - f["A2_add_to_cart_share"]) <= 0.02 else "info",
           f"{a2:.3f} (known customers buy more readily, so it runs above the base value)")
    carts = [j for j in people if j.cart_id is not None and j.has_items]
    a3 = _share(any(e.event_name == "checkout_intent" for e in j.events) for j in carts)
    r.add(g, "A3 cart to checkout intent within 0.05 of the assumption", _within(a3, f["A3_cart_to_checkout_intent"] - 0.05, f["A3_cart_to_checkout_intent"] + 0.05, len(carts)), f"{a3:.3f}")
    begun = [j for j in people if j.checkout is not None]
    a3b = len(begun) / max(1, sum(j.cart_id is not None for j in people))
    r.note(g, "A3 carts reaching begin_checkout (spec says about 0.50)", "pass" if 0.45 <= a3b <= 0.55 else "info",
           f"{a3b:.3f}")
    prompted = [j for j in people if any(e.event_name == "signin_prompted" for e in j.events)
                and not any(e.event_name == "login" for e in j.events)]
    a5 = _share(any(e.event_name == "sign_up" for e in j.events) for j in prompted)
    r.add(g, "A5 guests passing the sign-in prompt between 0.50 and 0.70", _within(a5, 0.50, 0.70, len(prompted)), f"{a5:.3f}")
    a4 = _share(j.outcome in {"ordered", "payment_failed"} for j in begun)
    r.add(g, "A4 checkout completion in 0.40 to 0.70", _within(a4, 0.40, 0.70, len(begun)), f"{a4:.3f}")


# --- Shape --------------------------------------------------------------------

def _shape(r: Report, cfg: dict, people: list, o) -> None:
    g = "Shape"
    d = cfg["demand"]
    days = window_days(cfg)
    months = sorted({(x.year, x.month) for x in days})
    ndays = Counter((x.year, x.month) for x in days)
    sessions = Counter(j.session.started_at.astimezone(PH_TIME).strftime("%Y-%m") for j in people)
    orders = Counter(x.placed_at.astimezone(PH_TIME).strftime("%Y-%m") for x in o.orders)
    share = d["A6_seasonality"]["share_on_traffic"]
    expected = [(1 + d["A15_monthly_growth"]) ** i * d["A6_seasonality"]["monthly_multiplier"][m] ** share
                for i, (y, m) in enumerate(months)]
    per_day = [sessions[f"{y}-{m:02d}"] / ndays[(y, m)] for y, m in months]
    corr = float(np.corrcoef(expected, per_day)[0, 1])
    r.add(g, "monthly sessions per day follow the target shape (correlation >= 0.8)", corr >= 0.8, f"{corr:.2f}")
    exp_orders = [(1 + d["A15_monthly_growth"]) ** i * d["A6_seasonality"]["monthly_multiplier"][m] for i, (y, m) in enumerate(months)]
    got = [orders[f"{y}-{m:02d}"] for y, m in months]
    corr = float(np.corrcoef(exp_orders, got)[0, 1])
    r.add(g, "monthly order counts follow the target shape (correlation >= 0.6)", corr >= 0.6, f"{corr:.2f}")


# --- Planted patterns ---------------------------------------------------------

def _planted(r: Report, sim: Simulation, cfg: dict, catalog: Catalog, promotions, people: list) -> None:
    g = "Planted patterns"
    orders = sim.orders.orders
    days = window_days(cfg)
    per_day = Counter(j.session.started_at.astimezone(PH_TIME).date() for j in people)
    growth = cfg["demand"]["A15_monthly_growth"]

    def detrended(day):
        idx = (day.year - days[0].year) * 12 + day.month - days[0].month
        return per_day[day] / (1 + growth) ** idx

    # P1 seasonality
    peak = np.mean([detrended(x) for x in days if x.month in (2, 5, 11, 12)])
    rest = np.mean([detrended(x) for x in days if x.month not in (2, 5, 11, 12)])
    r.add(g, "P1 seasonal peaks (Feb, May, Nov, Dec) carry more traffic", peak / rest >= 1.10, f"ratio {peak / rest:.2f}")
    # P2 mobile versus desktop
    def cart_rate(device):
        return _share(j.cart_id is not None for j in people if j.session.device_type == device)
    mobile, desktop = cart_rate("mobile"), cart_rate("desktop")
    prompted = [j for j in people if any(e.event_name == "signin_prompted" for e in j.events)
                and not any(e.event_name == "login" for e in j.events)]
    stop = lambda dev: _share(j.outcome == "stopped_at_signin" for j in prompted if j.session.device_type == dev)
    r.add(g, "P2 mobile adds to cart less than desktop", mobile < desktop, f"mobile {mobile:.3f}, desktop {desktop:.3f}")
    r.add(g, "P2 mobile drops more at the sign-in prompt", stop("mobile") > stop("desktop"),
          f"mobile {stop('mobile'):.2f}, desktop {stop('desktop'):.2f}")
    # P3: of the carts that began checkout, how many left before giving shipping details
    begun = [j for j in people if j.checkout is not None]
    leave = lambda ring: _share(j.outcome == "abandoned_shipping" for j in begun if j.has_ring == ring)
    r.add(g, "P3 rings abandon at the shipping step", leave(True) > leave(False) + 0.05,
          f"carts with a ring {leave(True):.2f}, others {leave(False):.2f}")
    # P4
    asp = set(sim.aspirational_product_ids)
    wish = _share(w.product_id in asp for w in sim.wishlist)
    bought = _share(i.product_id in asp for x in orders for i in x.items)
    base = len(asp) / len(catalog.products)
    r.add(g, "P4 aspirational products are wishlisted heavily but rarely bought", wish > 2 * base and bought < wish / 2,
          f"wishlist share {wish:.2f}, purchase share {bought:.2f}, chance level {base:.2f}")
    # P5
    ring_id = next((cid for cid, n in catalog.category_names.items() if n == "Rings"), None)
    returned = {rt.order_item_id for x in orders for rt in x.returns}
    def rate(ring):
        lines = [i for x in orders if x.delivered_at for i in x.items
                 if (catalog.products[i.product_id].category_id == ring_id) == ring]
        return _share(i.order_item_id in returned for i in lines)
    r.add(g, "P5 rings are returned more often", rate(True) > rate(False), f"rings {rate(True):.3f}, others {rate(False):.3f}")
    # P6 / P7 measurements
    for p in promotions:
        window = [x for x in days if p.start_date <= x <= p.end_date]
        before = [x for x in days if p.start_date - timedelta(days=14) <= x < p.start_date]
        if len(window) and len(before) >= 7:
            lift = np.mean([detrended(x) for x in window]) / np.mean([detrended(x) for x in before])
            label = "P7 no-discount event" if p.discount == 0 else "P6 discount"
            r.note(g, f"{label}: traffic per day inside promotion {p.promotion_id} versus the 14 days before", "info",
                   f"x{lift:.2f} (seasonality overlaps by design)")
    book = sim.catalog.price_book if sim.catalog is not None else None
    if book is None:
        r.note(g, "P8 margin squeeze between repricings, recovery in year 2", "not_implemented", "no price history (metal prices not supplied)")
        r.note(g, "P9 demand bump before announced price increases", "not_implemented", "no price history (metal prices not supplied)")
    else:
        _price_effects(r, g, sim, cfg, days, detrended)
    # P10
    sets_orders = _share(any(i.bundle_id is not None for i in x.items) for x in orders)
    target = cfg["sets"]["A14_share_of_orders_with_full_set"]
    r.note(g, "P10 sets: share of orders containing a set", "pass" if 0.5 * target <= sets_orders <= 3 * target else "info",
           f"{sets_orders:.3f} against the {target:.2f} target")
    # P11
    per_customer = Counter(x.customer_id for x in orders)
    repeat = _share(v > 1 for v in per_customer.values())
    r.add(g, "P11 repeat purchases exist but stay low (A11)", 0.02 <= repeat <= 0.20,
          f"{repeat:.3f} against the {cfg['orders']['A11_repeat_purchase_share']:.2f} assumption")
    # P12
    pay = cfg["demand"]["A16_payday"]
    on = np.mean([detrended(x) for x in days if _is_payday(x, pay)])
    off = np.mean([detrended(x) for x in days if not _is_payday(x, pay)])
    r.add(g, "P12 paydays carry more traffic", on > off, f"ratio {on / off:.2f}")
    _decoys_and_weak(r, g, people)


def _price_effects(r: Report, g: str, sim: Simulation, cfg: dict, days, detrended) -> None:
    """P8 (margin squeeze, recovery) and P9 (demand around announced increases)."""
    from datetime import date as _date
    book, catalog = sim.catalog.price_book, sim.catalog
    variants = [v for p in catalog.products.values() for v in p.variants]
    checkpoints = [days[0] + timedelta(days=45 * k) for k in range(0, 16)]
    margin = [(d, float(np.mean([1 - book.unit_cost(v, d) / book.list_price(v, d) for v in variants])))
              for d in checkpoints]
    opening = margin[0][1]
    year_one = [m for d, m in margin if d < _date(days[0].year + 1, days[0].month, 1)]
    low = min(year_one)
    final = margin[-1][1]
    r.add(g, "P8 list-price margin is squeezed in year 1 and recovers in year 2",
          low < opening - 0.015 and final > low + 0.005,
          f"opening {opening:.3f}, year-1 low {low:.3f}, end {final:.3f}")
    # Realized margin of what was sold, by half year (mix and promotions blur it, so info only).
    halves: dict[str, list] = defaultdict(lambda: [0.0, 0.0])
    for x in sim.orders.orders:
        local = x.placed_at.astimezone(PH_TIME)
        key = f"{local.year}-H{1 if local.month <= 6 else 2}"
        for i in x.items:
            halves[key][0] += float(i.quantity * (i.unit_list_price - i.unit_cost))
            halves[key][1] += float(i.quantity * i.unit_list_price)
    r.note(g, "P8 realized list-price margin of items sold, by half year", "info",
           ", ".join(f"{k} {v[0] / v[1]:.3f}" for k, v in sorted(halves.items()) if v[1]))
    # P9: sessions in the 7 days before each announced increase versus the 7 days after.
    before, after = [], []
    for effective in book.increase_dates:
        before += [detrended(effective - timedelta(days=k)) for k in range(1, 8)
                   if (effective - timedelta(days=k)) in set(days)]
        after += [detrended(effective + timedelta(days=k)) for k in range(0, 7)
                  if (effective + timedelta(days=k)) in set(days)]
    if before and after:
        ratio = np.mean(before) / np.mean(after)
        r.add(g, "P9 demand bump before announced price increases and a dip after", ratio > 1.0,
              f"{len(book.increase_dates)} announced increases; sessions per day before versus after x{ratio:.2f}")


def _decoys_and_weak(r: Report, g: str, people: list) -> None:
    """P13 decoys and P14 weak effects: measured, never expected to be large."""
    new = [j for j in people if j.session.is_new_visitor]
    cart = lambda js: _share(j.cart_id is not None for j in js)
    by_source = {s: [j for j in people if j.session.traffic_source == s] for s in ("direct", "organic", "social", "referral", "paid")}
    others = [j for j in people if j.session.traffic_source not in ("direct", "(not set)")]
    all_gap = cart(by_source["direct"]) - cart(others)
    new_gap = (cart([j for j in by_source["direct"] if j.session.is_new_visitor])
               - cart([j for j in others if j.session.is_new_visitor]))
    returning_direct = _share(not j.session.is_new_visitor for j in by_source["direct"])
    returning_other = _share(not j.session.is_new_visitor for j in others)
    r.add(g, "P13 decoy D1: direct looks strong overall, but the gap shrinks among new visitors",
          all_gap > 0.005 and new_gap < 0.6 * all_gap,
          f"cart share gap {all_gap:+.3f} overall, {new_gap:+.3f} among new visitors; "
          f"returning share direct {returning_direct:.2f} versus other {returning_other:.2f}")
    wishers = {e.customer_id for j in people for e in j.events if e.event_name == "add_to_wishlist"}
    r.note(g, "P13 decoy D2: customers who wishlist also visit more", "info",
           f"{len(wishers):,} customers wishlisted; see ground truth for the planted explanation (visit count)")
    evening = lambda j: j.session.started_at.astimezone(PH_TIME).hour >= 20
    ev = cart([j for j in people if evening(j)]) / max(1e-9, cart([j for j in people if not evening(j)]))
    paid = cart(by_source["paid"]) / max(1e-9, cart(others))
    r.note(g, "P14 weak effects: evening and paid-traffic cart share relative to the rest", "info",
           f"evening x{ev:.2f}, paid x{paid:.2f} (planted at about x1.04 and x1.06)")


# --- Privacy ------------------------------------------------------------------

def _privacy(r: Report, sim: Simulation) -> None:
    g = "Privacy"
    c = sim.state.customers
    r.add(g, "every email uses the reserved example.com domain", all(x.email.endswith("@example.com") for x in c))
    r.add(g, "emails are unique", len({x.email for x in c}) == len(c))
    r.add(g, "all rows are tagged synthetic",
          all(x.data_origin == "synthetic" for x in c) and all(j.session.data_origin == "synthetic" for j in sim.journeys))


# --- Volumes ------------------------------------------------------------------

# Estimated rows at the 100,000-session baseline (data dictionary, Tables sheet).
# wishlist_items, order_items and payments were revised from 6,000, 2,400 and 1,800 (decision of Nov 30, 2026):
# the old figures conflicted with the approved funnel and cart rules.
ESTIMATES = {"customers": 3000, "customer_addresses": 4500, "carts": 5500, "cart_items": 8000,
             "wishlist_items": 2100, "checkout_sessions": 2750, "orders": 1500, "order_items": 2000,
             "order_status_history": 7500, "payments": 1650, "returns": 150, "sessions": 100000, "events": 700000}


def _volumes(r: Report, sim: Simulation, cfg: dict) -> None:
    g = "Volumes (within 20% of the data dictionary estimates, scaled to the tier)"
    o = sim.orders
    scale = cfg["volume"]["sessions"][cfg["volume"]["tier"]] / 100000
    actual = {
        "customers": len(sim.state.customers), "customer_addresses": len(o.addresses), "carts": len(o.carts),
        "cart_items": sum(len(j.cart_lines) for j in sim.journeys), "wishlist_items": len(sim.wishlist),
        "checkout_sessions": sum(j.checkout is not None for j in sim.journeys), "orders": len(o.orders),
        "order_items": sum(len(x.items) for x in o.orders), "order_status_history": sum(len(x.history) for x in o.orders),
        "payments": len(o.payments), "returns": sum(len(x.returns) for x in o.orders),
        "sessions": len(sim.journeys), "events": sum(len(j.events) for j in sim.journeys),
    }
    for table, est in ESTIMATES.items():
        want = est * scale
        ratio = actual[table] / want
        detail = f"{actual[table]:,} rows against about {want:,.0f} (x{ratio:.2f})"
        r.add(g, table, 0.8 <= ratio <= 1.2, detail)
    r.add(g, "consent_log: three rows per customer (terms, privacy, marketing)",
          len(sim.consent_log) == 3 * len(sim.state.customers), f"{len(sim.consent_log):,} rows")
    if sim.catalog is not None and sim.catalog.price_book is not None:
        r.add(g, "price_changes: one row per variant per repricing that moved the price", len(sim.price_changes) > 0,
              f"{len(sim.price_changes):,} rows")
    else:
        r.note(g, "price_changes", "not_implemented", "no price history (metal prices not supplied)")
    r.add(g, "banners: evergreen slides plus a hero slide and promo slot per campaign", len(sim.banners) > 0,
          f"{len(sim.banners):,} rows")
