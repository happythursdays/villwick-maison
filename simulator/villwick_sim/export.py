"""Write the simulation as one CSV file per table, in database load order.

The files match the columns of the app tables, so the loader can COPY them in
directly. Conventions: empty field = NULL, timestamps in UTC (ISO 8601), booleans
as true/false, money as plain decimals, properties as compact JSON.

Rows that the database numbers itself (cart items, status history, events) get their
ids here, in the order the sessions started, so the files are reproducible from the
seed. The catalog tables (products, variants, bundles, promotions, metal prices)
are seeded by the migrations and are not written.
"""

from __future__ import annotations

import csv
import json
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Callable, Iterable, Iterator

from .pipeline import Simulation

# Columns of each simulated table, in load order (dependencies first).
TABLE_COLUMNS: dict[str, tuple[str, ...]] = {
    "banners": ("banner_id", "placement", "headline", "image_url", "link_target", "promotion_id",
                "position", "start_date", "end_date"),
    "price_changes": ("price_change_id", "variant_id", "old_list_price", "new_list_price",
                      "effective_date", "reason"),
    "customers": ("customer_id", "auth_user_id", "email", "email_verified_at", "first_name", "last_name",
                  "mobile_number", "age_confirmed_at", "identity_verification_status", "verification_method",
                  "fraud_risk_flag", "signup_source", "data_origin", "created_at"),
    "customer_addresses": ("address_id", "customer_id", "address_type", "recipient_name", "line1", "line2",
                           "barangay", "city", "province", "region", "postal_code", "country", "is_default",
                           "created_at"),
    "consent_log": ("consent_id", "customer_id", "consent_type", "document_version", "accepted", "recorded_at"),
    "sessions": ("session_id", "anonymous_id", "customer_id", "started_at", "ended_at", "device_type",
                 "traffic_source", "utm_campaign", "landing_page", "is_new_visitor", "data_origin"),
    "carts": ("cart_id", "customer_id", "session_id", "status", "updated_at", "created_at"),
    "cart_items": ("cart_item_id", "cart_id", "variant_id", "quantity", "unit_price_at_add", "bundle_id",
                   "added_at", "removed_at"),
    "checkout_sessions": ("checkout_id", "cart_id", "session_id", "customer_id", "current_step", "status",
                          "started_at", "updated_at", "completed_at"),
    "orders": ("order_id", "customer_id", "cart_id", "checkout_id", "session_id", "order_status", "placed_at",
               "shipped_at", "delivered_at", "completed_at", "subtotal_list", "discount_total", "shipping_fee",
               "tax", "order_total", "currency", "payment_method", "shipping_address_id", "billing_address_id",
               "shipping_region", "fraud_review_status", "data_origin", "created_at"),
    "order_items": ("order_item_id", "order_id", "variant_id", "product_id", "quantity", "unit_list_price",
                    "unit_discount", "unit_net_price", "unit_cost", "promotion_id", "bundle_id",
                    "bundle_discount", "line_net_total"),
    "order_status_history": ("history_id", "order_id", "status", "changed_at"),
    "payments": ("payment_id", "order_id", "checkout_id", "method", "status", "amount", "paid_at"),
    "returns": ("return_id", "order_item_id", "quantity", "reason_code", "requested_at", "resolved_at",
                "refund_amount", "restocked"),
    "wishlist_items": ("wishlist_item_id", "customer_id", "product_id", "added_at", "removed_at"),
    "events": ("event_id", "session_id", "anonymous_id", "customer_id", "event_name", "event_timestamp",
               "product_id", "variant_id", "cart_id", "checkout_id", "order_id", "bundle_id", "properties",
               "data_origin"),
}


def format_value(value) -> str:
    """One CSV field. None becomes the empty string (NULL on load)."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, float):
        return repr(round(value, 4))
    if isinstance(value, dict):
        return json.dumps(value, separators=(",", ":"), sort_keys=True, default=str)
    return str(value)


def _rows(sim: Simulation) -> dict[str, Callable[[], Iterator[tuple]]]:
    """Row generators, one per table, in the column order of TABLE_COLUMNS."""
    o = sim.orders
    journeys = sim.journeys                      # sorted by start time, bots included

    def banners():
        for b in sim.banners:
            yield (b.banner_id, b.placement, b.headline, None, b.link_target, b.promotion_id, b.position,
                   b.start_date, b.end_date)

    def price_changes():
        for i, c in enumerate(sim.price_changes, start=1):
            yield (i, c.variant_id, c.old_list_price, c.new_list_price, c.effective_date, c.reason)

    def customers():
        for c in sim.state.customers:
            yield (c.customer_id, None, c.email, c.email_verified_at, c.first_name, c.last_name,
                   c.mobile_number, c.age_confirmed_at, c.identity_verification_status, c.verification_method,
                   c.fraud_risk_flag, c.signup_source, c.data_origin, c.created_at)

    def addresses():
        for a in o.addresses:
            yield (a.address_id, a.customer_id, a.address_type, a.recipient_name, a.line1, a.line2, a.barangay,
                   a.city, a.province, a.region, a.postal_code, a.country, a.is_default, a.created_at)

    def consent():
        for r in sim.consent_log:
            yield (r.consent_id, r.customer_id, r.consent_type, r.document_version, r.accepted, r.recorded_at)

    def sessions():
        for j in journeys:
            s = j.session
            yield (s.session_id, s.anonymous_id, j.customer_id, s.started_at, j.t_end, s.device_type,
                   s.traffic_source, s.utm_campaign, s.landing_page, s.is_new_visitor, s.data_origin)

    def carts():
        for c in o.carts:
            yield (c.cart_id, c.customer_id, c.session_id, c.status, c.updated_at, c.created_at)

    def cart_items():
        lines = sorted((l for j in journeys for l in j.cart_lines), key=lambda l: (l.cart_id, l.added_at))
        for i, l in enumerate(lines, start=1):
            yield (i, l.cart_id, l.variant_id, l.quantity, round(l.unit_price_at_add, 2), l.bundle_id,
                   l.added_at, l.removed_at)

    def checkouts():
        for j in journeys:
            c = j.checkout
            if c is not None:
                yield (c.checkout_id, c.cart_id, c.session_id, c.customer_id, c.current_step, c.status,
                       c.started_at, c.updated_at, c.completed_at)

    def orders():
        for x in o.orders:
            yield (x.order_id, x.customer_id, x.cart_id, x.checkout_id, x.session_id, x.order_status,
                   x.placed_at, x.shipped_at, x.delivered_at, x.completed_at, x.subtotal_list,
                   x.discount_total, x.shipping_fee, x.tax, x.order_total, x.currency, x.payment_method,
                   x.shipping_address_id, x.billing_address_id, x.shipping_region, x.fraud_review_status,
                   x.data_origin, x.placed_at)

    def order_items():
        for x in o.orders:
            for i in x.items:
                yield (i.order_item_id, i.order_id, i.variant_id, i.product_id, i.quantity, i.unit_list_price,
                       i.unit_discount, i.unit_net_price, i.unit_cost, i.promotion_id, i.bundle_id,
                       i.bundle_discount, i.line_net_total)

    def history():
        n = 0
        for x in o.orders:
            for h in x.history:
                n += 1
                yield (n, h.order_id, h.status, h.changed_at)

    def payments():
        for p in o.payments:
            yield (p.payment_id, p.order_id, p.checkout_id, p.method, p.status, p.amount, p.paid_at)

    def returns():
        for x in o.orders:
            for r in x.returns:
                yield (r.return_id, r.order_item_id, r.quantity, r.reason_code, r.requested_at, r.resolved_at,
                       r.refund_amount, r.restocked)

    def wishlist():
        for w in sim.wishlist:
            yield (w.wishlist_item_id, w.customer_id, w.product_id, w.added_at, w.removed_at)

    def events():
        n = 0
        for j in journeys:
            for e in j.events:
                n += 1
                yield (n, e.session_id, e.anonymous_id, e.customer_id, e.event_name, e.event_timestamp,
                       e.product_id, e.variant_id, e.cart_id, e.checkout_id, e.order_id, e.bundle_id,
                       e.properties or None, e.data_origin)

    return {"banners": banners, "price_changes": price_changes, "customers": customers,
            "customer_addresses": addresses, "consent_log": consent, "sessions": sessions, "carts": carts,
            "cart_items": cart_items, "checkout_sessions": checkouts, "orders": orders,
            "order_items": order_items, "order_status_history": history, "payments": payments,
            "returns": returns, "wishlist_items": wishlist, "events": events}


def table_rows(sim: Simulation) -> dict[str, Callable[[], Iterator[tuple]]]:
    """Row generators in load order."""
    rows = _rows(sim)
    return {name: rows[name] for name in TABLE_COLUMNS}


def write_csv(sim: Simulation, out_dir: Path | str) -> dict[str, int]:
    """Write one CSV per table into out_dir and return the row count of each."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}
    for name, generator in table_rows(sim).items():
        columns = TABLE_COLUMNS[name]
        n = 0
        with open(out / f"{name}.csv", "w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle, lineterminator="\n")
            writer.writerow(columns)
            for row in generator():
                if len(row) != len(columns):
                    raise ValueError(f"{name}: row has {len(row)} values, expected {len(columns)}")
                writer.writerow([format_value(v) for v in row])
                n += 1
        counts[name] = n
    return counts


def write_ground_truth(sim: Simulation, path: Path | str) -> Path:
    """Write ground_truth.json (what was planted). Not to be opened until the findings are written."""
    from .pipeline import ground_truth
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(ground_truth(sim), indent=2, sort_keys=True, default=str), encoding="utf-8")
    return target
