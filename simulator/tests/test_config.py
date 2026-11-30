import copy

import pytest

from villwick_sim.config import ConfigError, load_assumptions, validate


@pytest.fixture
def cfg():
    return load_assumptions()


def test_default_file_loads_and_passes_every_rule(cfg):
    assert cfg["volume"]["sessions"]["baseline"] == 100000


def test_traffic_mix_includes_not_set(cfg):
    assert cfg["visitors"]["A18_traffic_source_mix"]["(not set)"] == 0.02


def test_mix_that_does_not_add_up_is_rejected(cfg):
    bad = copy.deepcopy(cfg)
    bad["visitors"]["A17_device_mix"]["mobile"] = 0.70
    with pytest.raises(ConfigError, match="A17_device_mix"):
        validate(bad)


def test_traffic_source_the_database_rejects_is_caught(cfg):
    bad = copy.deepcopy(cfg)
    bad["visitors"]["A18_traffic_source_mix"]["email"] = 0.0
    with pytest.raises(ConfigError, match="database rejects"):
        validate(bad)


def test_missing_month_is_rejected(cfg):
    bad = copy.deepcopy(cfg)
    del bad["demand"]["A6_seasonality"]["monthly_multiplier"][12]
    with pytest.raises(ConfigError, match="months 1 to 12"):
        validate(bad)


def test_return_window_must_be_168_hours(cfg):
    bad = copy.deepcopy(cfg)
    bad["orders"]["return_window_hours"] = 120
    with pytest.raises(ConfigError, match="168"):
        validate(bad)


def test_checkout_completion_outside_range_is_rejected(cfg):
    bad = copy.deepcopy(cfg)
    bad["funnel"]["A4_step_pass"]["payment"] = 0.30
    with pytest.raises(ConfigError, match="A4 range"):
        validate(bad)


def test_hour_weights_must_cover_24_hours(cfg):
    bad = copy.deepcopy(cfg)
    bad["visitors"]["hour_of_day_weights_local"] = [1.0] * 23
    with pytest.raises(ConfigError, match="24"):
        validate(bad)


def test_landing_page_mix_must_add_up(cfg):
    bad = copy.deepcopy(cfg)
    bad["visitors"]["landing_page_mix"]["/"] = 0.9
    with pytest.raises(ConfigError, match="landing_page_mix"):
        validate(bad)


def test_rejects_ring_shipping_drop_that_removes_every_pass():
    cfg = load_assumptions()
    cfg["funnel"]["P3_ring_shipping"]["drop"] = 0.9
    with pytest.raises(ConfigError, match="P3_ring_shipping"):
        validate(cfg)


def test_rejects_pass_through_range_out_of_order():
    cfg = load_assumptions()
    cfg["pricing"]["A8_pass_through_range"] = [1.0, 0.7]
    with pytest.raises(ConfigError, match="A8_pass_through_range"):
        validate(cfg)
