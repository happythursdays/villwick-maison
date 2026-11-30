"""Load and check config/assumptions.yaml.

The simulator reads every tunable number from this one file. load_assumptions()
returns the file as a nested dict and raises ConfigError with a plain message
if a value breaks a rule (a mix that does not add up to 100%, a missing month,
and so on). Failing early here is cheaper than finding a bad number in the
generated data.
"""

from __future__ import annotations

import math
from pathlib import Path

import yaml

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "config" / "assumptions.yaml"

# Allowed values of sessions.traffic_source (migration 0004 plus 0009).
TRAFFIC_SOURCES = {"direct", "organic", "social", "referral", "paid", "(not set)"}
DEVICES = {"mobile", "desktop", "tablet"}
PAYMENT_METHODS = {"card", "ewallet", "cash_on_delivery"}
TOLERANCE = 1e-6


class ConfigError(ValueError):
    """The assumptions file breaks a rule."""


def _check_mix(name: str, mix: dict) -> None:
    total = sum(mix.values())
    if not math.isclose(total, 1.0, abs_tol=TOLERANCE):
        raise ConfigError(f"{name} must add up to 1.0, but adds up to {total:.4f}")
    bad = [k for k, v in mix.items() if v < 0]
    if bad:
        raise ConfigError(f"{name} has negative shares: {bad}")


def _check_share(name: str, value: float) -> None:
    if not 0 <= value <= 1:
        raise ConfigError(f"{name} must be between 0 and 1, but is {value}")


def validate(cfg: dict) -> None:
    """Raise ConfigError if any rule is broken."""
    # Window and volume
    if cfg["window"]["months"] != 24:
        raise ConfigError("window.months must be 24 (version 1 simulates 24 months)")
    tier = cfg["volume"]["tier"]
    if tier not in cfg["volume"]["sessions"]:
        raise ConfigError(f"volume.tier '{tier}' is not one of {list(cfg['volume']['sessions'])}")

    # Mixes that must add up to 100%
    visitors = cfg["visitors"]
    _check_mix("visitors.A17_device_mix", visitors["A17_device_mix"])
    _check_mix("visitors.A18_traffic_source_mix", visitors["A18_traffic_source_mix"])
    _check_mix("visitors.A19_shopper_types", visitors["A19_shopper_types"])
    _check_mix("visitors.A22_region_mix", visitors["A22_region_mix"])
    _check_mix("orders.payment_mix", cfg["orders"]["payment_mix"])
    _check_mix("visitors.landing_page_mix", visitors["landing_page_mix"])
    _check_share("visitors.returning_same_device_share", visitors["returning_same_device_share"])
    _check_share("visitors.A19_returning_visitor_share", visitors["A19_returning_visitor_share"])
    hours = visitors["hour_of_day_weights_local"]
    if len(hours) != 24 or min(hours) < 0 or sum(hours) <= 0:
        raise ConfigError("visitors.hour_of_day_weights_local needs 24 non-negative weights")

    # Names must match what the database accepts
    unknown = set(visitors["A18_traffic_source_mix"]) - TRAFFIC_SOURCES
    if unknown:
        raise ConfigError(f"A18_traffic_source_mix has values the database rejects: {sorted(unknown)}")
    if set(visitors["A17_device_mix"]) != DEVICES:
        raise ConfigError(f"A17_device_mix must have exactly {sorted(DEVICES)}")
    if set(cfg["orders"]["payment_mix"]) != PAYMENT_METHODS:
        raise ConfigError(f"orders.payment_mix must have exactly {sorted(PAYMENT_METHODS)}")

    # Seasonality needs all 12 months
    months = cfg["demand"]["A6_seasonality"]["monthly_multiplier"]
    if sorted(months) != list(range(1, 13)):
        raise ConfigError("A6_seasonality.monthly_multiplier must have months 1 to 12")
    if len(cfg["demand"]["A16_weekday_multiplier"]) != 7:
        raise ConfigError("A16_weekday_multiplier must have 7 values (Monday first)")

    # Shares between 0 and 1
    f = cfg["funnel"]
    for key in ("A1_product_view_share", "A2_add_to_cart_share",
                "A3_cart_to_checkout_intent", "A3_begin_checkout_overall"):
        _check_share(f"funnel.{key}", f[key])
    for key, value in f["A4_step_pass"].items():
        _check_share(f"funnel.A4_step_pass.{key}", value)
    _check_share("funnel.A5_guest_stops_at_signin_prompt.base", f["A5_guest_stops_at_signin_prompt"]["base"])
    _check_share("sets.A13_set_discount", cfg["sets"]["A13_set_discount"])
    _check_share("orders.A21_payment_failure_rate", cfg["orders"]["A21_payment_failure_rate"])
    _check_share("orders.A21_cancellation_rate", cfg["orders"]["A21_cancellation_rate"])

    # Checkout completion should land in the A4 range (about 40% to 70%)
    completion = math.prod(f["A4_step_pass"].values())
    if not 0.40 <= completion <= 0.70:
        raise ConfigError(f"checkout completion is {completion:.2f}, outside the A4 range 0.40 to 0.70")

    # Browsing and cart behavior
    b = cfg["behavior"]
    _check_mix("behavior.quantity", {str(k): v for k, v in b["quantity"].items()})
    if b["add_to_cart_modifiers"]["known_customer"] <= 0:
        raise ConfigError("behavior.add_to_cart_modifiers.known_customer must be positive")
    for name in ("device", "returning", "shopper_type"):
        if any(m <= 0 for m in b["add_to_cart_modifiers"][name].values()):
            raise ConfigError(f"behavior.add_to_cart_modifiers.{name} must be positive")
    if set(b["add_to_cart_modifiers"]["shopper_type"]) != set(visitors["A19_shopper_types"]):
        raise ConfigError("behavior shopper_type modifiers must cover the same types as visitors.A19_shopper_types")
    if set(b["extra_products_geometric_p"]) != set(visitors["A19_shopper_types"]):
        raise ConfigError("behavior.extra_products_geometric_p must cover every shopper type")
    if any(not 0 < p <= 1 for p in b["extra_products_geometric_p"].values()):
        raise ConfigError("behavior.extra_products_geometric_p values must be in (0, 1]")
    for name in ("search_before_browse_prob", "filter_prob_per_list", "select_content_prob",
                 "home_extra_list_prob", "new_list_prob_between_products", "banner_view_prob_when_active",
                 "banner_click_prob", "second_line_prob", "third_line_prob", "remove_line_prob", "view_cart_prob"):
        _check_share(f"behavior.{name}", b[name])

    # Sign-in and checkout
    c = cfg["checkout"]
    _check_mix("checkout.verification_status_mix", c["verification_status_mix"])
    for name in ("known_customer_signed_in_share", "login_stop_prob", "email_verified_share", "register_without_cart_prob"):
        _check_share(f"checkout.{name}", c[name])

    # Order rules
    o = cfg["orders"]
    _check_mix("orders.fraud.review_outcome", o["fraud"]["review_outcome"])
    for name, mix in o["return_reason_mix"].items():
        _check_mix(f"orders.return_reason_mix.{name}", mix)
    for name in ("payment_retry_success", "separate_billing_share", "billing_differs_share", "return_approval_rate", "return_restock_share"):
        _check_share(f"orders.{name}", o[name])

    # Returning-visitor weights
    if set(visitors["returning_weight_by_shopper_type"]) != set(visitors["A19_shopper_types"]):
        raise ConfigError("visitors.returning_weight_by_shopper_type must cover every shopper type")
    if any(w <= 0 for w in visitors["returning_weight_by_shopper_type"].values()):
        raise ConfigError("visitors.returning_weight_by_shopper_type must be positive")
    _check_share("visitors.utm_tagged_share", visitors["utm_tagged_share"])

    # Data quality
    for name in ("A24_bot_or_test_session_share", "A24_duplicate_or_out_of_order_event_share",
                 "A24_missing_optional_field_share", "bot_reuse_share", "duplicate_same_timestamp_share",
                 "out_of_order_share_of_noise"):
        _check_share(f"data_quality.{name}", cfg["data_quality"][name])

    # Planted effects added with price history, wishlists, decoys and weak effects
    p = cfg["pricing"]
    low, high = p["A8_pass_through_range"]
    if not 0 < low <= high <= 1.5:
        raise ConfigError("pricing.A8_pass_through_range must satisfy 0 < low <= high <= 1.5")
    for name in ("P8_year1_squeeze", "P8_year2_catch_up"):
        if p[name] <= 0:
            raise ConfigError(f"pricing.{name} must be positive")
    _check_share("pricing.announce_min_share", p["announce_min_share"])
    p3 = cfg["funnel"]["P3_ring_shipping"]
    if not 0 <= p3["drop"] + p3["mobile_extra_drop"] < cfg["funnel"]["A4_step_pass"]["shipping"]:
        raise ConfigError("funnel.P3_ring_shipping drops must leave a positive shipping pass rate")
    for name in ("wishlist_guest_tap_prob", "wishlist_guest_register_prob"):
        _check_share(f"checkout.{name}", cfg["checkout"][name])
    _check_share("visitors.D1_returning_direct_share", visitors["D1_returning_direct_share"])
    if not 0 <= cfg["weak_effects"]["W1_evening_from_hour"] <= 23:
        raise ConfigError("weak_effects.W1_evening_from_hour must be a local hour 0 to 23")
    _check_share("consent.marketing_opt_in_share", cfg["consent"]["marketing_opt_in_share"])

    # Return window is exactly 7 x 24 hours
    if cfg["orders"]["return_window_hours"] != 168:
        raise ConfigError("orders.return_window_hours must be 168 (7 x 24)")


def load_assumptions(path: Path | str = DEFAULT_PATH) -> dict:
    """Read the YAML file, check it, and return it as a dict."""
    with open(path, encoding="utf-8") as handle:
        cfg = yaml.safe_load(handle)
    validate(cfg)
    return cfg
