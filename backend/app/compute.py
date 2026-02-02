from __future__ import annotations

import math
from typing import Optional

from .schemas import (
    SizingRequest,
    SizingResponse,
    SizingOutputs,
    TankOutput,
    UnitValue,
    PerformanceOutputs,
    PressurantSummaryOutputs,
    RegulatorOutputs,
    MassClosureOutputs
)
from .chimp_lander_parity import compute_chimp_lander, G0, INCH_TO_M, PSI_TO_PA, K_TO_R
from .storage import load_table


def _find_material(name: str) -> Optional[dict]:
    for row in load_table("materials").get("rows", []):
        if row.get("name") == name:
            return row
    return None


def _material_yield_psi(material: Optional[dict]) -> Optional[float]:
    if not material:
        return None
    if material.get("yield_strength_psi") is not None:
        return float(material["yield_strength_psi"])
    if material.get("yield_strength_pa") is not None:
        return float(material["yield_strength_pa"]) / PSI_TO_PA
    return None


def _material_density(material: Optional[dict]) -> Optional[float]:
    if not material:
        return None
    if material.get("density_kg_m3") is not None:
        return float(material["density_kg_m3"])
    return None


def _to_pa(value: UnitValue) -> float:
    if value.unit in {"psi", "psia"}:
        return value.value * PSI_TO_PA
    if value.unit == "Pa":
        return value.value
    if value.unit == "kPa":
        return value.value * 1e3
    if value.unit == "MPa":
        return value.value * 1e6
    if value.unit == "bar":
        return value.value * 1e5
    return value.value


def _to_m3(value: UnitValue) -> float:
    if value.unit == "m^3":
        return value.value
    if value.unit == "L":
        return value.value / 1000.0
    if value.unit == "ft^3":
        return value.value / 35.31466672148859
    return value.value


def _to_in(value: UnitValue) -> float:
    if value.unit == "in":
        return value.value
    if value.unit == "m":
        return value.value / INCH_TO_M
    if value.unit == "ft":
        return value.value / (INCH_TO_M * 12.0)
    return value.value


def _to_k(value: UnitValue) -> float:
    if value.unit == "K":
        return value.value
    if value.unit == "R":
        return value.value / K_TO_R
    return value.value


def compute_sizing(payload: SizingRequest) -> SizingResponse:
    chimp = compute_chimp_lander(payload.inputs)
    warnings: list[str] = []

    def tank_output(parity, tank_input, meop_psi: float, ambient_psia: float) -> TankOutput:
        inner_diameter_in = parity.inner_diameter_in
        outer_diameter_in = inner_diameter_in + 2.0 * parity.thickness_sph_in
        inner_radius_in = inner_diameter_in / 2.0
        thickness_in = parity.thickness_sph_in

        if thickness_in > 0:
            thin_wall_ratio = inner_radius_in / thickness_in
            if thin_wall_ratio < 10.0:
                warnings.append(
                    f"Tank '{parity.name}' r/t={thin_wall_ratio:.1f} < 10; thin-wall assumption may be invalid."
                )

        hoop_stress_psi = (meop_psi - ambient_psia) * (outer_diameter_in / 2.0) / max(thickness_in * 2.0, 1e-9)
        material = _find_material(tank_input.material)
        yield_strength_psi = _material_yield_psi(material)
        allowable_psi = (yield_strength_psi / tank_input.fos) if yield_strength_psi and tank_input.fos else hoop_stress_psi
        margin = (allowable_psi / hoop_stress_psi - 1.0) if hoop_stress_psi > 0 else 0.0

        return TankOutput(
            name=parity.name,
            shape="cylinder",
            inner_radius=UnitValue(value=inner_radius_in, unit="in"),
            inner_diameter=UnitValue(value=inner_diameter_in, unit="in"),
            outer_diameter=UnitValue(value=outer_diameter_in, unit="in"),
            cylinder_length=UnitValue(value=parity.height_in, unit="in"),
            volume=UnitValue(value=parity.volume_m3, unit="m^3"),
            liquid_volume=UnitValue(value=parity.volume_m3, unit="m^3"),
            ullage_volume=UnitValue(value=0.0, unit="m^3"),
            thickness=UnitValue(value=thickness_in, unit="in"),
            mass=UnitValue(value=parity.mass_kg, unit="kg"),
            hoop_stress=UnitValue(value=hoop_stress_psi, unit="psi"),
            allowable_stress=UnitValue(value=allowable_psi, unit="psi"),
            margin_of_safety=margin
        )

    ambient_psia = payload.inputs.mission.ambient_pressure.value if payload.inputs.mission.ambient_pressure else 14.7
    fuel_meop_psi = payload.inputs.tanks[0].meop.value
    ox_meop_psi = payload.inputs.tanks[1].meop.value if len(payload.inputs.tanks) > 1 else fuel_meop_psi

    tanks = [
        tank_output(chimp.fuel_tank, payload.inputs.tanks[0], fuel_meop_psi, ambient_psia),
        tank_output(chimp.ox_tank, payload.inputs.tanks[1] if len(payload.inputs.tanks) > 1 else payload.inputs.tanks[0], ox_meop_psi, ambient_psia)
    ]

    isp = payload.inputs.propulsion.isp.value
    delta_v = isp * G0 * math.log(max(chimp.flight.wet_mass_kg, 1e-9) / max(chimp.flight.dry_mass_kg, 1e-9))
    total_impulse = isp * G0 * chimp.flight.propellant_mass_kg

    performance = PerformanceOutputs(
        mdot_min=UnitValue(value=payload.inputs.propulsion.mdot_min.value if payload.inputs.propulsion.mdot_min else 0.0, unit="kg/s"),
        mdot_max=UnitValue(value=payload.inputs.propulsion.mdot_max.value if payload.inputs.propulsion.mdot_max else 0.0, unit="kg/s"),
        mdot_nominal=UnitValue(value=chimp.flight.mdot_avg_kg_s, unit="kg/s"),
        total_impulse=UnitValue(value=total_impulse, unit="N*s"),
        delta_v_ideal=UnitValue(value=delta_v, unit="m/s"),
        twr_initial=payload.inputs.vehicle.twr_initial_target or 0.0,
        twr_final=payload.inputs.vehicle.twr_final_target or 0.0,
        propellant_mass=UnitValue(value=chimp.flight.propellant_mass_kg, unit="kg"),
        propellant_mass_fraction=chimp.flight.propellant_mass_kg / chimp.flight.wet_mass_kg if chimp.flight.wet_mass_kg > 0 else 0.0
    )

    pressurant_volume_m3 = _to_m3(payload.inputs.pressurant.copv_volume)
    pressurant_pressure_pa = _to_pa(payload.inputs.pressurant.initial_pressure)
    pressurant_temp_k = _to_k(payload.inputs.pressurant.initial_temperature)
    gas_r = payload.inputs.pressurant.gas_constant.value
    pressurant_mass_initial = (
        pressurant_pressure_pa * pressurant_volume_m3 / (gas_r * pressurant_temp_k)
        if gas_r > 0 and pressurant_temp_k > 0
        else chimp.pressurant.gas_mass_isenthalpic_kg
    )
    required_volume_m3 = chimp.pressurant.copv_total_l_isenthalpic / 1000.0
    volume_margin = (
        (pressurant_volume_m3 - required_volume_m3) / required_volume_m3
        if required_volume_m3 > 0
        else 0.0
    )
    mass_margin = (
        (pressurant_mass_initial - chimp.pressurant.gas_mass_isenthalpic_kg) / chimp.pressurant.gas_mass_isenthalpic_kg
        if chimp.pressurant.gas_mass_isenthalpic_kg > 0
        else 0.0
    )

    copv_material_name = payload.inputs.pressurant.copv_material or payload.inputs.tanks[0].material
    copv_material = _find_material(copv_material_name)
    copv_density = _material_density(copv_material)
    copv_mass_estimate = None
    if payload.inputs.pressurant.copv_outer_diameter and copv_density:
        od_in = _to_in(payload.inputs.pressurant.copv_outer_diameter)
        t_in = chimp.pressurant.copv_wall_thickness_in
        id_in = max(od_in - 2.0 * t_in, 0.0)
        or_m = (od_in / 2.0) * INCH_TO_M
        ir_m = (id_in / 2.0) * INCH_TO_M
        shell_volume = (4.0 / 3.0) * math.pi * max(or_m ** 3 - ir_m ** 3, 0.0)
        copv_mass_estimate = UnitValue(value=shell_volume * copv_density, unit="kg")

    pressurant_summary = PressurantSummaryOutputs(
        copv_mass_initial=UnitValue(value=pressurant_mass_initial, unit="kg"),
        pressurant_mass_required=UnitValue(value=chimp.pressurant.gas_mass_isenthalpic_kg, unit="kg"),
        pressurant_margin=mass_margin,
        copv_volume_required=UnitValue(value=chimp.pressurant.copv_total_l_isenthalpic, unit="L"),
        copv_volume_margin=volume_margin,
        copv_thickness=UnitValue(value=chimp.pressurant.copv_wall_thickness_in, unit="in"),
        copv_mass_estimate=copv_mass_estimate
    )

    regulator = RegulatorOutputs(
        scfm_total=UnitValue(value=chimp.regulator.total_scfm, unit="scfm"),
        scfm_fuel=UnitValue(value=chimp.regulator.fuel_scfm, unit="scfm"),
        scfm_ox=UnitValue(value=chimp.regulator.ox_scfm, unit="scfm"),
        acfm_total=UnitValue(value=chimp.regulator.fuel_cfm + chimp.regulator.ox_cfm, unit="cfm"),
        rating_scfm=payload.inputs.regulator.rating_scfm,
        rating_pass=(
            payload.inputs.regulator.rating_scfm.value >= chimp.regulator.total_scfm
            if payload.inputs.regulator.rating_scfm
            else None
        )
    )

    mass_closure = MassClosureOutputs(
        dry_mass_base=UnitValue(value=chimp.flight.dry_mass_kg, unit="kg"),
        tank_mass_total=UnitValue(value=chimp.fuel_tank.mass_kg + chimp.ox_tank.mass_kg, unit="kg"),
        pressurant_gas_mass=UnitValue(value=chimp.pressurant.gas_mass_isenthalpic_kg, unit="kg"),
        copv_mass=copv_mass_estimate,
        pressurant_system_mass=UnitValue(
            value=chimp.pressurant.gas_mass_isenthalpic_kg + (copv_mass_estimate.value if copv_mass_estimate else 0.0),
            unit="kg"
        ),
        wet_mass=UnitValue(value=chimp.flight.wet_mass_kg, unit="kg"),
        wet_mass_margin=None,
        twr_initial=payload.inputs.vehicle.twr_initial_target or 0.0,
        twr_final=payload.inputs.vehicle.twr_final_target or 0.0,
        twr_initial_target=payload.inputs.vehicle.twr_initial_target,
        twr_final_target=payload.inputs.vehicle.twr_final_target,
        twr_target_pass=None
    )

    return SizingResponse(
        outputs=SizingOutputs(
            tanks=tanks,
            warnings=warnings,
            performance=performance,
            pressurant=pressurant_summary,
            regulator=regulator,
            mass_closure=mass_closure,
            chimp=chimp
        )
    )
