from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class UnitValue(BaseModel):
    value: float
    unit: str


class ConstraintLimits(BaseModel):
    max_accel_up: UnitValue
    max_accel_down: UnitValue
    max_vel_up: UnitValue
    max_vel_down: UnitValue


class MissionInputs(BaseModel):
    target_altitude: UnitValue
    hover_time: UnitValue = Field(default_factory=lambda: UnitValue(value=0.0, unit="s"))
    hover_time_case2: Optional[UnitValue] = None
    constraints: ConstraintLimits
    total_time: Optional[UnitValue] = None
    touchdown_velocity: Optional[UnitValue] = None
    target_final_altitude: Optional[UnitValue] = None
    ambient_pressure: Optional[UnitValue] = None


class VehicleInputs(BaseModel):
    dry_mass: UnitValue
    initial_wet_mass: Optional[UnitValue] = None
    wet_mass_limit: Optional[UnitValue] = None
    twr_initial_target: Optional[float] = None
    twr_final_target: Optional[float] = None
    mass_growth_fraction: float = 0.0


class PropulsionInputs(BaseModel):
    thrust_min: UnitValue
    thrust_max: UnitValue
    isp: UnitValue
    mixture_ratio: float
    mdot_min: Optional[UnitValue] = None
    mdot_max: Optional[UnitValue] = None


class PropellantInputs(BaseModel):
    fuel_name: Optional[str] = None
    ox_name: Optional[str] = None
    fuel_mass: UnitValue
    ox_mass: UnitValue
    fuel_density: UnitValue
    ox_density: UnitValue
    fuel_temperature: Optional[UnitValue] = None
    ox_temperature: Optional[UnitValue] = None
    fuel_ullage_fraction: float = 0.0
    ox_ullage_fraction: float = 0.0
    fuel_reserve_fraction: float = 0.0
    ox_reserve_fraction: float = 0.0
    fuel_unusable_fraction: float = 0.0
    ox_unusable_fraction: float = 0.0


class TankInput(BaseModel):
    name: str
    shape: Literal["cylinder", "sphere"]
    material: str
    meop: UnitValue
    fos: float
    inner_radius: Optional[UnitValue] = None
    inner_diameter: Optional[UnitValue] = None
    outer_diameter: Optional[UnitValue] = None
    cylinder_length: Optional[UnitValue] = None
    target_volume: Optional[UnitValue] = None
    min_thickness: Optional[UnitValue] = None
    corrosion_allowance: Optional[UnitValue] = None
    ullage: float = 0.0


class PressurantInputs(BaseModel):
    gas: str
    gas_constant: UnitValue
    gas_gamma: Optional[float] = None
    initial_pressure: UnitValue
    initial_temperature: UnitValue
    regulator_setpoint: UnitValue
    lower_limit: UnitValue
    copv_volume: UnitValue
    sizing_method: Literal["ideal-gas", "isentropic", "isenthalpic"] = "ideal-gas"
    scheme: Literal["regulated", "blowdown"] = "regulated"
    copv_shape: Literal["sphere", "cylinder"] = "sphere"
    copv_material: Optional[str] = None
    copv_meop: Optional[UnitValue] = None
    copv_fos: float = 1.5
    copv_inner_radius: Optional[UnitValue] = None
    copv_outer_diameter: Optional[UnitValue] = None
    copv_cylinder_length: Optional[UnitValue] = None
    copv_min_thickness: Optional[UnitValue] = None
    copv_corrosion_allowance: Optional[UnitValue] = None


class RegulatorInputs(BaseModel):
    standard_pressure: UnitValue
    standard_temperature: UnitValue
    actual_temperature: Optional[UnitValue] = None
    rating_scfm: Optional[UnitValue] = None


class ThrottleSegment(BaseModel):
    duration: UnitValue
    throttle: float = Field(ge=0.0, le=1.0)
    label: Optional[str] = None


class SimulationInputs(BaseModel):
    mode: Literal["auto", "schedule"] = "auto"
    dt: UnitValue = Field(default_factory=lambda: UnitValue(value=0.05, unit="s"))
    max_time: UnitValue = Field(default_factory=lambda: UnitValue(value=300.0, unit="s"))
    gravity: UnitValue = Field(default_factory=lambda: UnitValue(value=9.80665, unit="m/s^2"))
    initial_altitude: UnitValue = Field(default_factory=lambda: UnitValue(value=0.0, unit="m"))
    initial_velocity: UnitValue = Field(default_factory=lambda: UnitValue(value=0.0, unit="m/s"))
    segments: list[ThrottleSegment] = Field(default_factory=list)


class ScenarioInputs(BaseModel):
    mission: MissionInputs
    vehicle: VehicleInputs
    propulsion: PropulsionInputs
    propellants: PropellantInputs
    tanks: list[TankInput]
    pressurant: PressurantInputs
    regulator: RegulatorInputs
    simulation: SimulationInputs


class Scenario(BaseModel):
    id: str
    name: str
    inputs: ScenarioInputs


class Project(BaseModel):
    schema_version: str
    name: str
    scenarios: list[Scenario]


class TankOutput(BaseModel):
    name: str
    shape: str
    inner_radius: UnitValue
    inner_diameter: UnitValue
    outer_diameter: UnitValue
    cylinder_length: Optional[UnitValue] = None
    volume: UnitValue
    liquid_volume: UnitValue
    ullage_volume: UnitValue
    thickness: UnitValue
    mass: UnitValue
    hoop_stress: UnitValue
    allowable_stress: UnitValue
    margin_of_safety: float


class PerformanceOutputs(BaseModel):
    mdot_min: UnitValue
    mdot_max: UnitValue
    mdot_nominal: UnitValue
    total_impulse: UnitValue
    delta_v_ideal: UnitValue
    twr_initial: float
    twr_final: float
    propellant_mass: UnitValue
    propellant_mass_fraction: float


class PressurantSummaryOutputs(BaseModel):
    copv_mass_initial: UnitValue
    pressurant_mass_required: UnitValue
    pressurant_margin: float
    copv_volume_required: UnitValue
    copv_volume_margin: float
    copv_thickness: Optional[UnitValue] = None
    copv_mass_estimate: Optional[UnitValue] = None


class RegulatorOutputs(BaseModel):
    scfm_total: UnitValue
    scfm_fuel: UnitValue
    scfm_ox: UnitValue
    acfm_total: UnitValue
    rating_scfm: Optional[UnitValue] = None
    rating_pass: Optional[bool] = None


class MassClosureOutputs(BaseModel):
    dry_mass_base: UnitValue
    tank_mass_total: UnitValue
    pressurant_gas_mass: UnitValue
    copv_mass: Optional[UnitValue] = None
    pressurant_system_mass: UnitValue
    wet_mass: UnitValue
    wet_mass_margin: Optional[UnitValue] = None
    twr_initial: float
    twr_final: float
    twr_initial_target: Optional[float] = None
    twr_final_target: Optional[float] = None
    twr_target_pass: Optional[bool] = None


class ChimpFlightParity(BaseModel):
    duration_s: float
    wet_mass_kg: float
    dry_mass_kg: float
    propellant_mass_kg: float
    fuel_mass_kg: float
    ox_mass_kg: float
    mdot_avg_kg_s: float
    max_accel_up_m_s2: float
    max_accel_down_m_s2: float
    t_req_max_up_s: float
    t_req_max_down_s: float
    max_up_vel_to_0: float
    max_down_vel_to_0: float
    vel_dist_up: float
    vel_up_dur: float
    vel_dist_down: float
    vel_down_dur: float
    flight_case_1_time_s: float
    flight_case_2_time_s: float


class ChimpTankParity(BaseModel):
    name: str
    volume_m3: float
    volume_l: float
    volume_ft3: float
    sphere_equiv_diameter_in: float
    thickness_sph_in: float
    thickness_cyl_in: float
    inner_diameter_in: float
    inner_radius_m: float
    outer_radius_m: float
    height_in: float
    height_ft: float
    mass_kg: float


class ChimpPressurantParity(BaseModel):
    copv_total_l_isentropic: float
    gas_mass_isentropic_kg: float
    copv_total_l_isenthalpic: float
    gas_mass_isenthalpic_kg: float
    copv_wall_thickness_in: float
    t_actual_r: float
    fuel_req_ft3_isentropic: float
    ox_req_ft3_isentropic: float
    fuel_req_ft3_isenthalpic: float
    ox_req_ft3_isenthalpic: float


class ChimpRegulatorParity(BaseModel):
    fuel_cfm: float
    ox_cfm: float
    fuel_scfm: float
    ox_scfm: float
    total_scfm: float


class ChimpMassClosureParity(BaseModel):
    dry_without_tanks_kg: float
    available_dry_mass_kg: float


class ChimpLanderOutputs(BaseModel):
    flight: ChimpFlightParity
    fuel_tank: ChimpTankParity
    ox_tank: ChimpTankParity
    pressurant: ChimpPressurantParity
    regulator: ChimpRegulatorParity
    mass_closure: ChimpMassClosureParity


class SizingOutputs(BaseModel):
    tanks: list[TankOutput]
    warnings: list[str] = Field(default_factory=list)
    performance: PerformanceOutputs
    pressurant: PressurantSummaryOutputs
    regulator: RegulatorOutputs
    mass_closure: MassClosureOutputs
    chimp: Optional[ChimpLanderOutputs] = None


class SizingRequest(BaseModel):
    inputs: ScenarioInputs


class SizingResponse(BaseModel):
    outputs: SizingOutputs


class SimTimeSeries(BaseModel):
    time_s: list[float]
    altitude_m: list[float]
    velocity_m_s: list[float]
    acceleration_m_s2: list[float]
    thrust_n: list[float]
    throttle: list[float]
    mass_kg: list[float]
    fuel_kg: list[float]
    ox_kg: list[float]
    copv_pressure_pa: list[float]
    pressurant_mass_kg: list[float]
    twr: list[float]
    mass_flow_kg_s: list[float]


class SimEvents(BaseModel):
    touchdown_time_s: Optional[float] = None
    depletion_time_s: Optional[float] = None
    violations: list[str] = Field(default_factory=list)
    max_accel_m_s2: Optional[float] = None
    max_velocity_m_s: Optional[float] = None
    min_fuel_kg: Optional[float] = None
    min_ox_kg: Optional[float] = None
    min_pressurant_pressure_pa: Optional[float] = None
    min_twr: Optional[float] = None
    max_twr: Optional[float] = None
    fuel_reserve_time_s: Optional[float] = None
    ox_reserve_time_s: Optional[float] = None
    pressurant_lower_time_s: Optional[float] = None


class SimulationOutputs(BaseModel):
    series: SimTimeSeries
    events: SimEvents


class SimulationRequest(BaseModel):
    inputs: ScenarioInputs


class SimulationResponse(BaseModel):
    outputs: SimulationOutputs
