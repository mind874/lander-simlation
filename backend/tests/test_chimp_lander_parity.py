import math

import pytest

from app.chimp_lander_parity import compute_chimp_lander, chimp_lander_defaults


def assert_close(actual: float, expected: float, tol: float = 1e-4) -> None:
    assert math.isfinite(actual)
    assert abs(actual - expected) <= tol


def test_chimp_lander_parity() -> None:
    inputs = chimp_lander_defaults()
    outputs = compute_chimp_lander(inputs)

    flight = outputs.flight
    assert_close(flight.duration_s, 64.8728, 1e-4)
    assert_close(flight.wet_mass_kg, 305.8104, 1e-4)
    assert_close(flight.dry_mass_kg, 229.3578, 1e-4)
    assert_close(flight.propellant_mass_kg, 76.4526, 1e-4)
    assert_close(flight.max_accel_up_m_s2, 1.9620, 1e-4)
    assert_close(flight.max_accel_down_m_s2, -1.9620, 1e-4)
    assert_close(flight.t_req_max_up_s, 1.52905, 1e-4)
    assert_close(flight.t_req_max_down_s, 1.52905, 1e-4)
    assert_close(flight.flight_case_1_time_s, 39.3527, 1e-4)
    assert_close(flight.flight_case_2_time_s, 44.3527, 1e-4)
    assert_close(flight.fuel_mass_kg, 34.7512, 1e-4)
    assert_close(flight.ox_mass_kg, 41.7014, 1e-4)

    fuel = outputs.fuel_tank
    assert_close(fuel.volume_m3, 0.0464588, 1e-4)
    assert_close(fuel.volume_l, 46.4588, 1e-4)
    assert_close(fuel.volume_ft3, 1.64068, 1e-4)
    assert_close(fuel.sphere_equiv_diameter_in, 17.5599, 1e-4)
    assert_close(fuel.thickness_sph_in, 0.128129, 1e-4)
    assert_close(fuel.thickness_cyl_in, 0.0706682, 1e-4)
    assert_close(fuel.height_in, 40.6041, 1e-4)
    assert_close(fuel.height_ft, 3.38367, 1e-4)
    assert_close(fuel.mass_kg, 10.4818, 1e-3)

    ox = outputs.ox_tank
    assert_close(ox.volume_m3, 0.0397156, 1e-4)
    assert_close(ox.volume_l, 39.7156, 1e-4)
    assert_close(ox.volume_ft3, 1.40254, 1e-4)
    assert_close(ox.sphere_equiv_diameter_in, 16.6656, 1e-4)
    assert_close(ox.thickness_sph_in, 0.121603, 1e-4)
    assert_close(ox.height_in, 34.6148, 1e-4)
    assert_close(ox.height_ft, 2.88456, 1e-4)
    assert_close(ox.mass_kg, 8.48640, 1e-3)

    press = outputs.pressurant
    assert_close(press.copv_total_l_isentropic, 18.42825, 1e-4)
    assert_close(press.gas_mass_isentropic_kg, 6.46669, 1e-4)
    assert_close(press.copv_total_l_isenthalpic, 23.30633, 1e-4)
    assert_close(press.gas_mass_isenthalpic_kg, 8.17846, 1e-4)
    assert_close(press.copv_wall_thickness_in, 0.89756, 1e-4)

    regulator = outputs.regulator
    assert_close(press.t_actual_r, 480.66, 1e-2)
    assert_close(regulator.fuel_cfm, 1.93140, 1e-4)
    assert_close(regulator.ox_cfm, 1.65108, 1e-4)
    assert_close(regulator.fuel_scfm, 64.9478, 1e-3)
    assert_close(regulator.ox_scfm, 55.5211, 1e-3)
    assert_close(regulator.total_scfm, 120.4689, 1e-3)

    mass = outputs.mass_closure
    assert_close(mass.dry_without_tanks_kg, 221.1793, 1e-4)
    assert_close(mass.available_dry_mass_kg, 202.2111, 1e-4)
