"""Orders, payments, delivery and returns (click-path model, slice C).

Takes every journey that ended as ready_to_order and turns it into an order with
its lines, payment, status history, shipping and delivery dates, and any return.
Also builds the cart records and the customers' addresses.

Rules (simulator specification, section 8):
- Card and e-wallet payments can fail (A21). A failed payment is stored without an
  order; some shoppers retry. Cash on delivery cannot fail and is marked paid on delivery.
- placed -> paid -> shipped (1 to 3 days) -> delivered (2 to 7 days, 2 to 4 in NCR) ->
  completed at delivered_at + 7 days when no return is requested.
- A small share of orders is cancelled before shipment (A21), including orders that
  fail the fraud review.
- Returns are requested inside the 7 x 24 hour window, more often for rings (A10).
  A fully approved return of every line ends the order as refunded; otherwise the
  order ends as completed at the resolution time.
- Anything after the end of the window has not happened yet: the status stops where
  it would be on the last simulated day.

Not applied yet: price history (lines use the catalog's current price and cost) and
refund events (the returns table carries the refund).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import numpy as np

from .browse import EventRecord, Journey
from .catalog import Catalog
from .checkout import CheckoutState, Customer
from .demand import Promotion, window_days
from .sessions import PH_TIME

CENT = Decimal("0.01")

# region -> [(city, province, postal code)]
REGION_PLACES = {
    "NCR": [("Quezon City", "Metro Manila", "1100"), ("Makati", "Metro Manila", "1200"),
            ("Taguig", "Metro Manila", "1630"), ("Pasig", "Metro Manila", "1600")],
    "Region IV-A (CALABARZON)": [("Antipolo", "Rizal", "1870"), ("Calamba", "Laguna", "4027"),
                                 ("Dasmarinas", "Cavite", "4114")],
    "Region III (Central Luzon)": [("Angeles", "Pampanga", "2009"), ("San Fernando", "Pampanga", "2000"),
                                   ("Malolos", "Bulacan", "3000")],
    "Region VII (Central Visayas)": [("Cebu City", "Cebu", "6000"), ("Mandaue", "Cebu", "6014")],
    "Region XI (Davao Region)": [("Davao City", "Davao del Sur", "8000")],
    "Other": [("Iloilo City", "Iloilo", "5000"), ("Baguio", "Benguet", "2600"),
              ("Cagayan de Oro", "Misamis Oriental", "9000"), ("Legazpi", "Albay", "4500")],
}


def money(x) -> Decimal:
    return Decimal(str(x)).quantize(CENT)


@dataclass
class Address:
    address_id: int
    customer_id: object
    address_type: str                    # shipping | billing
    recipient_name: str
    line1: str
    line2: str | None
    barangay: str
    city: str
    province: str
    region: str
    postal_code: str
    country: str
    is_default: bool
    created_at: datetime


@dataclass
class OrderItem:
    order_item_id: int
    order_id: int
    variant_id: int
    product_id: int
    quantity: int
    unit_list_price: Decimal
    unit_discount: Decimal
    unit_net_price: Decimal
    unit_cost: Decimal
    promotion_id: int | None
    bundle_id: int | None
    bundle_discount: Decimal
    line_net_total: Decimal


@dataclass
class Payment:
    payment_id: int
    order_id: int | None
    checkout_id: int
    method: str
    status: str                          # pending | succeeded | failed | refunded
    amount: Decimal
    paid_at: datetime | None


@dataclass
class StatusChange:
    order_id: int
    status: str
    changed_at: datetime


@dataclass
class ReturnRecord:
    return_id: int
    order_item_id: int
    quantity: int
    reason_code: str
    requested_at: datetime
    resolved_at: datetime | None
    refund_amount: Decimal | None
    restocked: bool


@dataclass
class Order:
    order_id: int
    customer_id: object
    cart_id: int
    checkout_id: int
    session_id: object
    order_status: str
    placed_at: datetime
    shipped_at: datetime | None
    delivered_at: datetime | None
    completed_at: datetime | None
    subtotal_list: Decimal
    discount_total: Decimal
    shipping_fee: Decimal
    tax: Decimal
    order_total: Decimal
    payment_method: str
    shipping_address_id: int
    billing_address_id: int
    shipping_region: str
    fraud_review_status: str
    items: list[OrderItem] = field(default_factory=list)
    history: list[StatusChange] = field(default_factory=list)
    returns: list[ReturnRecord] = field(default_factory=list)
    currency: str = "PHP"
    data_origin: str = "synthetic"


@dataclass
class CartRecord:
    cart_id: int
    customer_id: object | None
    session_id: object
    status: str                          # active | converted | expired
    created_at: datetime
    updated_at: datetime


@dataclass
class OrderResult:
    orders: list[Order] = field(default_factory=list)
    payments: list[Payment] = field(default_factory=list)       # includes failed payments with no order
    addresses: list[Address] = field(default_factory=list)
    carts: list[CartRecord] = field(default_factory=list)


def window_end(cfg: dict) -> datetime:
    """The first instant after the simulation window (UTC)."""
    last = window_days(cfg)[-1] + timedelta(days=1)
    return datetime(last.year, last.month, last.day, tzinfo=PH_TIME).astimezone(timezone.utc)


def _choice(rng, mix: dict) -> str:
    keys = list(mix)
    p = np.array([mix[k] for k in keys], dtype=float)
    return str(keys[int(rng.choice(len(keys), p=p / p.sum()))])


def _make_address(cfg, state, customer: Customer, address_type, region, ids, when, rng) -> Address:
    city, province, postal = REGION_PLACES[region][int(rng.integers(len(REGION_PLACES[region])))]
    return Address(
        address_id=next(ids), customer_id=customer.customer_id, address_type=address_type,
        recipient_name=f"{customer.first_name} {customer.last_name}",
        line1=state.fake.street_address(), line2=None,
        barangay=f"Barangay {int(rng.integers(1, 900))}", city=city, province=province,
        region=region, postal_code=postal, country="Philippines", is_default=True, created_at=when)


def _best_promotion(promos: list[Promotion], product, day: date) -> Promotion | None:
    best = None
    for p in promos:
        if not (p.start_date <= day <= p.end_date) or p.discount <= 0:
            continue
        if p.category_ids or p.product_ids:
            if product.product_id not in p.product_ids and product.category_id not in p.category_ids:
                continue
        if best is None or p.discount > best.discount:
            best = p
    return best


def _build_items(catalog, promos, journey, order_id, item_ids) -> list[OrderItem]:
    variants = {v.variant_id: v for p in catalog.products.values() for v in p.variants}
    items = []
    for line in journey.cart_lines:
        if line.removed_at is not None:
            continue
        v = variants[line.variant_id]
        product = catalog.products[v.product_id]
        list_price = money(line.list_price_at_add or v.list_price)
        order_day = journey.t_end.astimezone(PH_TIME).date()
        qty = line.quantity
        if line.bundle_id is not None:
            bundle = catalog.bundles[line.bundle_id]
            unit_discount, promo_id = Decimal("0.00"), None
            bundle_discount = (list_price * qty * money(bundle.discount_pct)).quantize(CENT)
        else:
            day = line.added_at.astimezone(PH_TIME).date()
            promo = _best_promotion(promos, product, day)
            unit_discount = money(max(0.0, float(list_price) - line.unit_price_at_add))
            promo_id = promo.promotion_id if promo is not None and unit_discount > 0 else None
            bundle_discount = Decimal("0.00")
        net = list_price - unit_discount
        items.append(OrderItem(next(item_ids), order_id, v.variant_id, v.product_id, qty, list_price,
                               unit_discount, net, money(catalog.unit_cost(v, order_day)), promo_id, line.bundle_id,
                               bundle_discount, (qty * net - bundle_discount).quantize(CENT)))
    return items


def place_orders(cfg: dict, catalog: Catalog, promotions: list[Promotion], journeys: list[Journey],
                 state: CheckoutState, rng: np.random.Generator) -> OrderResult:
    """Create orders for every journey that is ready to order, in session order."""
    import itertools

    o = cfg["orders"]
    fraud = o["fraud"]
    as_of = window_end(cfg)
    result = OrderResult()
    order_ids, item_ids, pay_ids = itertools.count(1), itertools.count(1), itertools.count(1)
    address_ids, return_ids = itertools.count(1), itertools.count(1)
    customers = {c.customer_id: c for c in state.customers}
    addresses: dict[object, tuple[Address, Address]] = {}

    # Registration collects a shipping address from every customer. Some also save a separate
    # billing address (a small share in another region); the rest bill to the shipping address.
    for customer in state.customers:
        region = _choice(rng, cfg["visitors"]["A22_region_mix"])
        ship = _make_address(cfg, state, customer, "shipping", region, address_ids, customer.created_at, rng)
        result.addresses.append(ship)
        bill = ship
        if rng.random() < o["separate_billing_share"]:
            bill_region = region
            if rng.random() < o["billing_differs_share"]:
                others = [r for r in REGION_PLACES if r != region]
                bill_region = others[int(rng.integers(len(others)))]
            bill = _make_address(cfg, state, customer, "billing", bill_region, address_ids, customer.created_at, rng)
            result.addresses.append(bill)
        addresses[customer.customer_id] = (ship, bill)

    for journey in journeys:
        if journey.outcome != "ready_to_order":
            continue
        session, checkout = journey.session, journey.checkout
        customer = customers[journey.customer_id]
        placed_at = journey.t_end + timedelta(seconds=int(rng.integers(2, 16)))

        ship, bill = addresses[customer.customer_id]

        # Prices and totals (using a provisional id; the order id is fixed once payment succeeds).
        provisional = _build_items(catalog, promotions, journey, 0, itertools.count(1))
        subtotal = sum((i.quantity * i.unit_list_price for i in provisional), Decimal("0.00"))
        discount = sum((i.quantity * i.unit_discount + i.bundle_discount for i in provisional), Decimal("0.00"))
        net = subtotal - discount
        fee = Decimal("0.00") if float(net) >= o["shipping_fee"]["free_over"] else money(o["shipping_fee"]["amount"])
        tax = (net * money(o["tax_rate"])).quantize(CENT)
        total = net + fee + tax
        method = journey.payment_method

        # Payment failure (card and e-wallet only).
        paid_at = None
        if method != "cash_on_delivery":
            if rng.random() < o["A21_payment_failure_rate"]:
                failed_at = placed_at
                result.payments.append(Payment(next(pay_ids), None, checkout.checkout_id, method, "failed",
                                               total, None))
                if rng.random() >= o["payment_retry_success"]:
                    checkout.status, checkout.current_step, checkout.completed_at = "abandoned", "payment", None
                    journey.outcome = "payment_failed"
                    continue
                delay = o["payment_retry_delay_minutes"]
                placed_at = failed_at + timedelta(minutes=float(rng.uniform(delay["min"], delay["max"])))
            paid_at = placed_at + timedelta(seconds=int(rng.integers(20, 300)))

        order_id = next(order_ids)
        items = _build_items(catalog, promotions, journey, order_id, item_ids)

        # Fraud review (rule-based points).
        pts = fraud["points"]
        score = 0
        if float(total) >= fraud["high_value_threshold"]:
            score += pts["high_value"]
        if bill.region != ship.region:
            score += pts["billing_mismatch"]
        if (placed_at - customer.created_at) <= timedelta(hours=fraud["new_account_hours"]):
            score += pts["new_account"]
        review = "none"
        if score >= fraud["flag_threshold"]:
            review = _choice(rng, fraud["review_outcome"])
            customer.fraud_risk_flag = True

        # Lifecycle.
        ship_days, deliver_days = o["A12_shipping_days"], o["A12_delivery_days"]
        d = deliver_days.get(ship.region, deliver_days["default"])
        shipped_at = placed_at + timedelta(days=float(rng.uniform(ship_days["min"], ship_days["max"])))
        delivered_at = shipped_at + timedelta(days=float(rng.uniform(d["min"], d["max"])))
        cancelled_at = None
        if review == "rejected":
            cancelled_at = placed_at + timedelta(minutes=float(rng.uniform(10, 360)))
        elif rng.random() < o["A21_cancellation_rate"]:
            cancelled_at = placed_at + (shipped_at - placed_at) * float(rng.uniform(0.05, 0.9))
        window = timedelta(hours=o["return_window_hours"])
        candidates: list[tuple[OrderItem, str, datetime]] = []
        return_rows: list[ReturnRecord] = []
        completed_at = None
        events: list[tuple[str, datetime]] = [("placed", placed_at)]
        if paid_at:
            events.append(("paid", paid_at))
        if cancelled_at:
            events.append(("cancelled", cancelled_at))
            shipped_at = delivered_at = None
        else:
            events += [("shipped", shipped_at), ("delivered", delivered_at)]
            for item in items:
                category = catalog.category_names.get(catalog.products[item.product_id].category_id, "")
                key = "rings" if category == "Rings" else "default"
                if rng.random() < o["A10_return_rate"][key]:
                    requested = delivered_at + timedelta(seconds=float(rng.uniform(0, window.total_seconds() - 1)))
                    candidates.append((item, _choice(rng, o["return_reason_mix"][key]), requested))
            if candidates:
                days = o["return_resolution_days"]
                resolved = max(c[2] for c in candidates) + timedelta(days=float(rng.uniform(days["min"], days["max"])))
                approved = [bool(rng.random() < o["return_approval_rate"]) for _ in candidates]
                full_refund = all(approved) and len(candidates) == len(items)
                events.append(("return_requested", min(c[2] for c in candidates)))
                events.append(("refunded" if full_refund else "completed", resolved))
                for (item, reason, requested), ok in zip(candidates, approved):
                    restock = ok and reason != "defect" and rng.random() < o["return_restock_share"]
                    return_rows.append(ReturnRecord(next(return_ids), item.order_item_id, item.quantity, reason,
                                                    requested, resolved,
                                                    item.line_net_total if ok else None, bool(restock)))
            else:
                events.append(("completed", delivered_at + window))

        # Apply the end of the window: anything later has not happened yet.
        keep = [(s, t) for s, t in events if t <= as_of or s == "placed"]
        history = [StatusChange(order_id, s, t) for s, t in sorted(keep, key=lambda x: x[1])]
        status = history[-1].status
        stamp = {s: t for s, t in keep}
        order = Order(
            order_id=order_id, customer_id=customer.customer_id, cart_id=journey.cart_id,
            checkout_id=checkout.checkout_id, session_id=session.session_id, order_status=status,
            placed_at=placed_at, shipped_at=stamp.get("shipped"), delivered_at=stamp.get("delivered"),
            completed_at=stamp.get("completed") or stamp.get("refunded"), subtotal_list=subtotal,
            discount_total=discount, shipping_fee=fee, tax=tax, order_total=total, payment_method=method,
            shipping_address_id=ship.address_id, billing_address_id=bill.address_id,
            shipping_region=ship.region, fraud_review_status=review, items=items, history=history)
        for ret in return_rows:
            if ret.requested_at > as_of:
                continue                                   # not requested yet
            if ret.resolved_at > as_of:                    # requested, not resolved yet
                ret = ReturnRecord(ret.return_id, ret.order_item_id, ret.quantity, ret.reason_code,
                                   ret.requested_at, None, None, False)
            order.returns.append(ret)
        result.orders.append(order)

        # Payment record.
        if method == "cash_on_delivery":
            pay_status = "failed" if cancelled_at else ("succeeded" if order.delivered_at else "pending")
            pay_time = order.delivered_at if pay_status == "succeeded" else None
        else:
            pay_status, pay_time = "succeeded", paid_at
            if cancelled_at or status == "refunded":
                pay_status = "refunded"
        result.payments.append(Payment(next(pay_ids), order_id, checkout.checkout_id, method, pay_status,
                                       total, pay_time))

        # Purchase event and journey bookkeeping.
        journey.events.append(EventRecord(
            session.session_id, session.anonymous_id, "purchase", placed_at, cart_id=journey.cart_id,
            customer_id=journey.customer_id, checkout_id=checkout.checkout_id, order_id=order_id,
            properties={"value": float(total), "tax": float(tax), "shipping": float(fee),
                        "currency": "PHP", "items": len(items)}))
        journey.t_end = placed_at
        journey.outcome = "ordered"

    result.carts = build_carts(cfg, journeys, result.orders, as_of)
    return result


def build_carts(cfg: dict, journeys: list[Journey], orders: list[Order], as_of: datetime) -> list[CartRecord]:
    """One row of app.carts per cart."""
    ordered = {o.cart_id: o for o in orders}
    expiry = timedelta(days=cfg["orders"]["cart_expiry_days"])
    carts = []
    for j in journeys:
        if j.cart_id is None:
            continue
        adds = [e.event_timestamp for e in j.events if e.event_name == "add_to_cart"]
        created, updated = min(adds), j.t_end
        if j.cart_id in ordered:
            status, updated = "converted", ordered[j.cart_id].placed_at
        else:
            status = "expired" if as_of - updated > expiry else "active"
        carts.append(CartRecord(j.cart_id, j.cart_customer_id, j.session.session_id, status, created, updated))
    return carts
