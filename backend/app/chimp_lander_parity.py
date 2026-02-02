from __future__ import annotations

import math
from typing import Optional

from .schemas import (
    ScenarioInputs,
    UnitValue,
    ChimpLanderOutputs,
    ChimpFlightParity,
    ChimpTankParity,
    ChimpPressurantParity,
    ChimpRegulatorParity,
    ChimpMassClosureParity
)
from .storage import load_table

INCH_TO_M = 0.0254
FT_TO_M = 0.3048
M3_TO_FT3 = 35.31466672148859
PSI_TO_PA = 6894.757293168
K_TO_R = 9.0 / 5.0
G0 = 9.81


def chimp_lander_defaults() -> ScenarioInputs:
    return ScenarioInputs(
        mission={
            "target_altitude": {"value": 50.0, "unit": "m"},
            "hover_time": {"value": 5.0, "unit": "s"},
            "hover_time_case2": {"value": 10.0, "unit": "s"},
            "constraints": {
                "max_accel_up": {"value": 5.0, "unit": "m/s^2"},
                "max_accel_down": {"value": 5.0, "unit": "m/s^2"},
                "max_vel_up": {"value": 3.0, "unit": "m/s"},
                "max_vel_down": {"value": 3.0, "unit": "m/s"}
            },
            "ambient_pressure": {"value": 12.2, "unit": "psia"}
        },
        vehicle={
            "dry_mass": {"value": 229.3578, "unit": "kg"},
            "twr_initial_target": 1.2,
            "twr_final_target": 0.8,
            "mass_growth_fraction": 0.0
        },
        propulsion={
            "thrust_min": {"value": 1800.0, "unit": "N"},
            "thrust_max": {"value": 3600.0, "unit": "N"},
            "isp": {"value": 230.0, "unit": "s"},
            "mixture_ratio": 1.2,
            "mdot_min": {"value": 0.857, "unit": "kg/s"},
            "mdot_max": {"value": 1.5, "unit": "kg/s"}
        },
        propellants={
            "fuel_name": "IPA(L)",
            "ox_name": "O2(L)",
            "fuel_mass": {"value": 34.7512, "unit": "kg"},
            "ox_mass": {"value": 41.7014, "unit": "kg"},
            "fuel_density": {"value": 748.0, "unit": "kg/m^3"},
            "ox_density": {"value": 1050.0, "unit": "kg/m^3"},
            "fuel_temperature": {"value": 297.0, "unit": "K"},
            "ox_temperature": {"value": 93.0, "unit": "K"},
            "fuel_ullage_fraction": 0.0,
            "ox_ullage_fraction": 0.0,
            "fuel_reserve_fraction": 0.0,
            "ox_reserve_fraction": 0.0,
            "fuel_unusable_fraction": 0.0,
            "ox_unusable_fraction": 0.0
        },
        tanks=[
            {
                "name": "Fuel",
                "shape": "cylinder",
                "material": "AL 5052",
                "meop": {"value": 450.0, "unit": "psi"},
                "fos": 2.0,
                "outer_diameter": {"value": 9.685, "unit": "in"}
            },
            {
                "name": "Oxidizer",
                "shape": "cylinder",
                "material": "AL 5052",
                "meop": {"value": 450.0, "unit": "psi"},
                "fos": 2.0,
                "outer_diameter": {"value": 9.685, "unit": "in"}
            }
        ],
        pressurant={
            "gas": "Nitrogen",
            "gas_constant": {"value": 296.7, "unit": "J/(kg*K)"},
            "gas_gamma": 1.4,
            "initial_pressure": {"value": 4500.0, "unit": "psi"},
            "initial_temperature": {"value": 298.0, "unit": "K"},
            "regulator_setpoint": {"value": 450.0, "unit": "psi"},
            "lower_limit": {"value": 600.0, "unit": "psi"},
            "copv_volume": {"value": 0.02330633, "unit": "m^3"},
            "copv_shape": "sphere",
            "copv_material": "AL 5052",
            "copv_fos": 2.0,
            "copv_outer_diameter": {"value": 6.0, "unit": "in"}
        },
        regulator={
            "standard_pressure": {"value": 14.7, "unit": "psia"},
            "standard_temperature": {"value": 528.0, "unit": "R"}
        },
        simulation={
            "mode": "auto",
            "dt": {"value": 0.05, "unit": "s"},
            "max_time": {"value": 120.0, "unit": "s"},
            "gravity": {"value": 9.81, "unit": "m/s^2"},
            "initial_altitude": {"value": 0.0, "unit": "m"},
            "initial_velocity": {"value": 0.0, "unit": "m/s"},
            "segments": []
        }
    )


def _to_kg(value: UnitValue) -> float:
    if value.unit == "kg":
        return value.value
    if value.unit == "lb":
        return value.value * 0.45359237
    raise ValueError(f"Unsupported mass unit: {value.unit}")


def _to_kg_s(value: UnitValue) -> float:
    if value.unit == "kg/s":
        return value.value
    if value.unit == "lb/s":
        return value.value * 0.45359237
    raise ValueError(f"Unsupported mass flow unit: {value.unit}")


def _to_n(value: UnitValue) -> float:
    if value.unit == "N":
        return value.value
    if value.unit == "kN":
        return value.value * 1000.0
    if value.unit == "lbf":
        return value.value * 4.4482216153
    raise ValueError(f"Unsupported force unit: {value.unit}")


def _to_m(value: UnitValue) -> float:
    if value.unit == "m":
        return value.value
    if value.unit == "ft":
        return value.value * FT_TO_M
    if value.unit == "in":
        return value.value * INCH_TO_M
    raise ValueError(f"Unsupported length unit: {value.unit}")


def _to_in(value: UnitValue) -> float:
    if value.unit == "in":
        return value.value
    return _to_m(value) / INCH_TO_M


def _to_m_s(value: UnitValue) -> float:
    if value.unit == "m/s":
        return value.value
    if value.unit == "ft/s":
        return value.value * FT_TO_M
    raise ValueError(f"Unsupported velocity unit: {value.unit}")


def _to_m_s2(value: UnitValue) -> float:
    if value.unit == "m/s^2":
        return value.value
    if value.unit == "ft/s^2":
        return value.value * FT_TO_M
    raise ValueError(f"Unsupported acceleration unit: {value.unit}")


def _to_s(value: UnitValue) -> float:
    if value.unit == "s":
        return value.value
    if value.unit == "min":
        return value.value * 60.0
    raise ValueError(f"Unsupported time unit: {value.unit}")


def _to_psi(value: UnitValue) -> float:
    if value.unit in {"psi", "psia"}:
        return value.value
    if value.unit == "Pa":
        return value.value / PSI_TO_PA
    if value.unit == "kPa":
        return (value.value * 1e3) / PSI_TO_PA
    if value.unit == "MPa":
        return (value.value * 1e6) / PSI_TO_PA
    if value.unit == "bar":
        return (value.value * 1e5) / PSI_TO_PA
    raise ValueError(f"Unsupported pressure unit: {value.unit}")


def _to_k(value: UnitValue) -> float:
    if value.unit == "K":
        return value.value
    if value.unit == "R":
        return value.value * 5.0 / 9.0
    raise ValueError(f"Unsupported temperature unit: {value.unit}")


def _to_r(value: UnitValue) -> float:
    if value.unit == "R":
        return value.value
    if value.unit == "K":
        return value.value * K_TO_R
    raise ValueError(f"Unsupported temperature unit: {value.unit}")


def _to_density(value: UnitValue) -> float:
    if value.unit == "kg/m^3":
        return value.value
    raise ValueError(f"Unsupported density unit: {value.unit}")


def _volume_m3_from_mass(mass_kg: float, density_kg_m3: float) -> float:
    return mass_kg / density_kg_m3


def _find_material(name: str, table: Optional[dict] = None) -> Optional[dict]:
    materials = (table or load_table("materials")).get("rows", [])
    for row in materials:
        if row.get("name") == name:
            return row
    return None


def _find_gas(name: str, table: Optional[dict] = None) -> Optional[dict]:
    gases = (table or load_table("gases")).get("rows", [])
    for row in gases:
        if row.get("name") == name:
            return row
    return None


def _material_yield_psi(material: dict) -> float:
    if "yield_strength_psi" in material:
        return float(material["yield_strength_psi"])
    if "yield_strength_pa" in material:
        return float(material["yield_strength_pa"]) / PSI_TO_PA
    raise ValueError("Material yield strength not found")


def _material_density(material: dict) -> float:
    return float(material.get("density_kg_m3", 0.0))


def _gas_r(gas: dict) -> float:
    return float(gas.get("gas_constant_j_kg_k", 0.0))


def _gas_gamma(gas: dict, fallback: float) -> float:
    if gas.get("gamma") is not None:
        return float(gas["gamma"])
    return fallback


def _gas_jt(gas: dict) -> float:
    return float(gas.get("jt_r_per_psi", 0.0))


def compute_chimp_lander(inputs: ScenarioInputs) -> ChimpLanderOutputs:
    altitude_m = _to_m(inputs.mission.target_altitude)
    v_up = _to_m_s(inputs.mission.constraints.max_vel_up)
    v_down = _to_m_s(inputs.mission.constraints.max_vel_down)
    hover_case1 = _to_s(inputs.mission.hover_time)
    hover_case2 = _to_s(inputs.mission.hover_time_case2 or inputs.mission.hover_time)

    initial_twr = inputs.vehicle.twr_initial_target or 0.0
    final_twr = inputs.vehicle.twr_final_target or 0.0

    thrust_max = _to_n(inputs.propulsion.thrust_max)
    thrust_min = _to_n(inputs.propulsion.thrust_min)

    if not inputs.propulsion.mdot_min or not inputs.propulsion.mdot_max:
        raise ValueError("Chimp Lander parity requires mdot_min and mdot_max inputs.")
    if initial_twr <= 0 or final_twr <= 0:
        raise ValueError("Chimp Lander parity requires initial and final TWR targets.")

    mdot_min = _to_kg_s(inputs.propulsion.mdot_min)
    mdot_max = _to_kg_s(inputs.propulsion.mdot_max)

    of_ratio = inputs.propulsion.mixture_ratio

    wet_mass_kg = thrust_max / (initial_twr * G0)
    dry_mass_kg = thrust_min / (final_twr * G0)
    prop_mass_kg = wet_mass_kg - dry_mass_kg
    ox_mass_kg = prop_mass_kg * (of_ratio / (1.0 + of_ratio))
    fuel_mass_kg = prop_mass_kg - ox_mass_kg

    mdot_avg = (mdot_min + mdot_max) / 2.0
    duration_s = prop_mass_kg / mdot_avg if mdot_avg > 0 else 0.0

    a_up = (thrust_max - wet_mass_kg * G0) / wet_mass_kg
    a_down = (thrust_min - dry_mass_kg * G0) / dry_mass_kg

    t_req_max_up = v_up / a_up if a_up != 0 else 0.0
    t_req_max_down = -v_down / a_down if a_down != 0 else 0.0

    max_up_vel_to_0 = -v_up / a_down if a_down != 0 else 0.0
    max_down_vel_to_0 = -v_down / a_up if a_up != 0 else 0.0

    vel_dist_up = altitude_m - (max_up_vel_to_0 - max_down_vel_to_0)
    vel_up_dur = vel_dist_up / v_up if v_up != 0 else 0.0

    vel_dist_down = altitude_m + (max_down_vel_to_0 - max_up_vel_to_0)
    vel_down_dur = vel_dist_down / v_down if v_down != 0 else 0.0

    flight_case_1_time = t_req_max_up + t_req_max_down + vel_up_dur + vel_down_dur + hover_case1
    flight_case_2_time = t_req_max_up + t_req_max_down + vel_up_dur + vel_down_dur + hover_case2

    fuel_density = _to_density(inputs.propellants.fuel_density)
    ox_density = _to_density(inputs.propellants.ox_density)

    fuel_vol_m3 = _volume_m3_from_mass(fuel_mass_kg, fuel_density)
    ox_vol_m3 = _volume_m3_from_mass(ox_mass_kg, ox_density)
    fuel_vol_l = fuel_vol_m3 * 1000.0
    ox_vol_l = ox_vol_m3 * 1000.0
    fuel_vol_ft3 = fuel_vol_m3 * M3_TO_FT3
    ox_vol_ft3 = ox_vol_m3 * M3_TO_FT3

    material_choice = inputs.tanks[0].material if inputs.tanks else ""
    material = _find_material(material_choice) or {}
    yield_strength_psi = _material_yield_psi(material)
    rho_material = _material_density(material)

    gas = _find_gas(inputs.pressurant.gas) or {}
    r_gas = _gas_r(gas)
    gamma = _gas_gamma(gas, inputs.pressurant.gas_gamma or 1.4)
    jt_r_per_psi = _gas_jt(gas)

    patm_psia = _to_psi(inputs.mission.ambient_pressure) if inputs.mission.ambient_pressure else 14.7

    def tank_parity(name: str, volume_m3: float, volume_ft3: float) -> ChimpTankParity:
        tank = next((t for t in inputs.tanks if name.lower() in t.name.lower()), inputs.tanks[0])
        od_in = _to_in(tank.outer_diameter) if tank.outer_diameter else _to_in(tank.inner_diameter) if tank.inner_diameter else 0.0
        meop_psi = _to_psi(tank.meop)
        fos = tank.fos

        diam_in = ((volume_m3 * 6.0 / math.pi) ** (1.0 / 3.0)) / INCH_TO_M
        t_sph_in = fos * (meop_psi - patm_psia) * (diam_in / 2.0) / (2.0 * yield_strength_psi)
        t_cyl_in = fos * (meop_psi - patm_psia) * (od_in / 2.0) / (2.0 * yield_strength_psi)
        id_in = od_in - 2.0 * t_sph_in
        ir_m = (id_in / 2.0) * INCH_TO_M
        or_m = (od_in / 2.0) * INCH_TO_M

        height_in = (volume_ft3 * 12.0 ** 3) / (math.pi * (id_in / 2.0) ** 2)
        height_ft = height_in / 12.0
        tank_mass_kg = (math.pi * or_m ** 2 - math.pi * ir_m ** 2) * (height_in * INCH_TO_M) * rho_material * 1.5

        return ChimpTankParity(
            name=name,
            volume_m3=volume_m3,
            volume_l=volume_m3 * 1000.0,
            volume_ft3=volume_ft3,
            sphere_equiv_diameter_in=diam_in,
            thickness_sph_in=t_sph_in,
            thickness_cyl_in=t_cyl_in,
            inner_diameter_in=id_in,
            inner_radius_m=ir_m,
            outer_radius_m=or_m,
            height_in=height_in,
            height_ft=height_ft,
            mass_kg=tank_mass_kg
        )

    fuel_tank = tank_parity("fuel", fuel_vol_m3, fuel_vol_ft3)
    ox_tank = tank_parity("ox", ox_vol_m3, ox_vol_ft3)

    p_init_psi = _to_psi(inputs.pressurant.initial_pressure)
    p_low_psi = _to_psi(inputs.pressurant.lower_limit)
    p_usable_psi = p_init_psi - p_low_psi
    p_avg_psi = (p_usable_psi + p_low_psi) / 2.0

    fuel_tank_input = next((t for t in inputs.tanks if "fuel" in t.name.lower()), inputs.tanks[0])
    ox_tank_input = next(
        (t for t in inputs.tanks if "ox" in t.name.lower() or "oxidizer" in t.name.lower()),
        inputs.tanks[1] if len(inputs.tanks) > 1 else inputs.tanks[0]
    )
    fuel_meop_psi = _to_psi(fuel_tank_input.meop)
    ox_meop_psi = _to_psi(ox_tank_input.meop)

    fuel_req_ft3 = fuel_vol_ft3 / (fuel_meop_psi / p_usable_psi) ** (-1.0 / gamma)
    ox_req_ft3 = ox_vol_ft3 / (ox_meop_psi / p_usable_psi) ** (-1.0 / gamma)

    fuel_req_m3 = fuel_req_ft3 / M3_TO_FT3
    ox_req_m3 = ox_req_ft3 / M3_TO_FT3

    copv_total_l_isentropic = (fuel_req_m3 + ox_req_m3) * 1000.0
    pressurant_temp_k = _to_k(inputs.pressurant.initial_temperature)
    gas_mass_isentropic_kg = (p_init_psi * PSI_TO_PA) * (copv_total_l_isentropic / 1000.0) / (r_gas * pressurant_temp_k)

    meop_avg = (fuel_meop_psi + ox_meop_psi) / 2.0
    t_standard_r = _to_r(inputs.regulator.standard_temperature)
    t_actual_r = t_standard_r + jt_r_per_psi * (meop_avg - p_avg_psi)

    fuel_req_ft3_isenthalpic = fuel_req_ft3 * (t_actual_r / t_standard_r) ** (1.0 / (1.0 - gamma))
    ox_req_ft3_isenthalpic = ox_req_ft3 * (t_actual_r / t_standard_r) ** (1.0 / (1.0 - gamma))

    copv_total_l_isenthalpic = ((fuel_req_ft3_isenthalpic + ox_req_ft3_isenthalpic) / M3_TO_FT3) * 1000.0
    gas_mass_isenthalpic_kg = (p_init_psi * PSI_TO_PA) * (copv_total_l_isenthalpic / 1000.0) / (r_gas * pressurant_temp_k)

    copv_od_in = _to_in(inputs.pressurant.copv_outer_diameter) if inputs.pressurant.copv_outer_diameter else 0.0
    copv_fos = inputs.pressurant.copv_fos
    copv_wall_t_in = copv_fos * (p_init_psi - patm_psia) * copv_od_in / (2.0 * yield_strength_psi)

    fuel_mdot = mdot_max / (1.0 + of_ratio)
    ox_mdot = mdot_max * of_ratio / (1.0 + of_ratio)

    fuel_cfm = ((fuel_mdot / fuel_density) * 60.0) * M3_TO_FT3
    ox_cfm = ((ox_mdot / ox_density) * 60.0) * M3_TO_FT3

    p_standard_psia = _to_psi(inputs.regulator.standard_pressure)
    fuel_scfm = fuel_cfm * (fuel_meop_psi / p_standard_psia) * (t_standard_r / t_actual_r)
    ox_scfm = ox_cfm * (ox_meop_psi / p_standard_psia) * (t_standard_r / t_actual_r)
    total_scfm = fuel_scfm + ox_scfm

    dry_without_tanks = dry_mass_kg - gas_mass_isenthalpic_kg
    available_dry_mass = dry_without_tanks - (fuel_tank.mass_kg + ox_tank.mass_kg)

    return ChimpLanderOutputs(
        flight=ChimpFlightParity(
            duration_s=duration_s,
            wet_mass_kg=wet_mass_kg,
            dry_mass_kg=dry_mass_kg,
            propellant_mass_kg=prop_mass_kg,
            fuel_mass_kg=fuel_mass_kg,
            ox_mass_kg=ox_mass_kg,
            mdot_avg_kg_s=mdot_avg,
            max_accel_up_m_s2=a_up,
            max_accel_down_m_s2=a_down,
            t_req_max_up_s=t_req_max_up,
            t_req_max_down_s=t_req_max_down,
            max_up_vel_to_0=max_up_vel_to_0,
            max_down_vel_to_0=max_down_vel_to_0,
            vel_dist_up=vel_dist_up,
            vel_up_dur=vel_up_dur,
            vel_dist_down=vel_dist_down,
            vel_down_dur=vel_down_dur,
            flight_case_1_time_s=flight_case_1_time,
            flight_case_2_time_s=flight_case_2_time
        ),
        fuel_tank=fuel_tank,
        ox_tank=ox_tank,
        pressurant=ChimpPressurantParity(
            copv_total_l_isentropic=copv_total_l_isentropic,
            gas_mass_isentropic_kg=gas_mass_isentropic_kg,
            copv_total_l_isenthalpic=copv_total_l_isenthalpic,
            gas_mass_isenthalpic_kg=gas_mass_isenthalpic_kg,
            copv_wall_thickness_in=copv_wall_t_in,
            t_actual_r=t_actual_r,
            fuel_req_ft3_isentropic=fuel_req_ft3,
            ox_req_ft3_isentropic=ox_req_ft3,
            fuel_req_ft3_isenthalpic=fuel_req_ft3_isenthalpic,
            ox_req_ft3_isenthalpic=ox_req_ft3_isenthalpic
        ),
        regulator=ChimpRegulatorParity(
            fuel_cfm=fuel_cfm,
            ox_cfm=ox_cfm,
            fuel_scfm=fuel_scfm,
            ox_scfm=ox_scfm,
            total_scfm=total_scfm
        ),
        mass_closure=ChimpMassClosureParity(
            dry_without_tanks_kg=dry_without_tanks,
            available_dry_mass_kg=available_dry_mass
        )
    )
