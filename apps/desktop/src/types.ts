export type UnitValue = {
  value: number;
  unit: string;
};

export type ConstraintLimits = {
  max_accel_up: UnitValue;
  max_accel_down: UnitValue;
  max_vel_up: UnitValue;
  max_vel_down: UnitValue;
};

export type MissionInputs = {
  target_altitude: UnitValue;
  hover_time: UnitValue;
  hover_time_case2?: UnitValue | null;
  constraints: ConstraintLimits;
  total_time?: UnitValue | null;
  touchdown_velocity?: UnitValue | null;
  target_final_altitude?: UnitValue | null;
  ambient_pressure?: UnitValue | null;
};

export type VehicleInputs = {
  dry_mass: UnitValue;
  initial_wet_mass?: UnitValue | null;
  wet_mass_limit?: UnitValue | null;
  twr_initial_target?: number | null;
  twr_final_target?: number | null;
  mass_growth_fraction?: number | null;
};

export type PropulsionInputs = {
  thrust_min: UnitValue;
  thrust_max: UnitValue;
  isp: UnitValue;
  mixture_ratio: number;
  mdot_min?: UnitValue | null;
  mdot_max?: UnitValue | null;
};

export type PropellantInputs = {
  fuel_name?: string | null;
  ox_name?: string | null;
  fuel_mass: UnitValue;
  ox_mass: UnitValue;
  fuel_density: UnitValue;
  ox_density: UnitValue;
  fuel_temperature?: UnitValue | null;
  ox_temperature?: UnitValue | null;
  fuel_ullage_fraction?: number | null;
  ox_ullage_fraction?: number | null;
  fuel_reserve_fraction?: number | null;
  ox_reserve_fraction?: number | null;
  fuel_unusable_fraction?: number | null;
  ox_unusable_fraction?: number | null;
};

export type TankInput = {
  name: string;
  shape: 'cylinder' | 'sphere';
  material: string;
  meop: UnitValue;
  fos: number;
  inner_radius?: UnitValue | null;
  inner_diameter?: UnitValue | null;
  outer_diameter?: UnitValue | null;
  cylinder_length?: UnitValue | null;
  target_volume?: UnitValue | null;
  min_thickness?: UnitValue | null;
  corrosion_allowance?: UnitValue | null;
  ullage?: number;
};

export type PressurantInputs = {
  gas: string;
  gas_constant: UnitValue;
  gas_gamma?: number | null;
  initial_pressure: UnitValue;
  initial_temperature: UnitValue;
  regulator_setpoint: UnitValue;
  lower_limit: UnitValue;
  copv_volume: UnitValue;
  sizing_method?: 'ideal-gas' | 'isentropic' | 'isenthalpic';
  scheme?: 'regulated' | 'blowdown';
  copv_shape?: 'sphere' | 'cylinder';
  copv_material?: string | null;
  copv_meop?: UnitValue | null;
  copv_fos?: number | null;
  copv_inner_radius?: UnitValue | null;
  copv_outer_diameter?: UnitValue | null;
  copv_cylinder_length?: UnitValue | null;
  copv_min_thickness?: UnitValue | null;
  copv_corrosion_allowance?: UnitValue | null;
};

export type RegulatorInputs = {
  standard_pressure: UnitValue;
  standard_temperature: UnitValue;
  actual_temperature?: UnitValue | null;
  rating_scfm?: UnitValue | null;
};

export type ThrottleSegment = {
  duration: UnitValue;
  throttle: number;
  label?: string | null;
};

export type SimulationInputs = {
  mode?: 'auto' | 'schedule';
  dt: UnitValue;
  max_time: UnitValue;
  gravity: UnitValue;
  initial_altitude: UnitValue;
  initial_velocity: UnitValue;
  segments: ThrottleSegment[];
};

export type ScenarioInputs = {
  mission: MissionInputs;
  vehicle: VehicleInputs;
  propulsion: PropulsionInputs;
  propellants: PropellantInputs;
  tanks: TankInput[];
  pressurant: PressurantInputs;
  regulator: RegulatorInputs;
  simulation: SimulationInputs;
};

export type Scenario = {
  id: string;
  name: string;
  inputs: ScenarioInputs;
};

export type Project = {
  schema_version: string;
  name: string;
  scenarios: Scenario[];
};

export type TankOutput = {
  name: string;
  shape: string;
  inner_radius: UnitValue;
  inner_diameter: UnitValue;
  outer_diameter: UnitValue;
  cylinder_length?: UnitValue | null;
  volume: UnitValue;
  liquid_volume: UnitValue;
  ullage_volume: UnitValue;
  thickness: UnitValue;
  mass: UnitValue;
  hoop_stress: UnitValue;
  allowable_stress: UnitValue;
  margin_of_safety: number;
};

export type PerformanceOutputs = {
  mdot_min: UnitValue;
  mdot_max: UnitValue;
  mdot_nominal: UnitValue;
  total_impulse: UnitValue;
  delta_v_ideal: UnitValue;
  twr_initial: number;
  twr_final: number;
  propellant_mass: UnitValue;
  propellant_mass_fraction: number;
};

export type PressurantSummaryOutputs = {
  copv_mass_initial: UnitValue;
  pressurant_mass_required: UnitValue;
  pressurant_margin: number;
  copv_volume_required: UnitValue;
  copv_volume_margin: number;
  copv_thickness?: UnitValue | null;
  copv_mass_estimate?: UnitValue | null;
};

export type RegulatorOutputs = {
  scfm_total: UnitValue;
  scfm_fuel: UnitValue;
  scfm_ox: UnitValue;
  acfm_total: UnitValue;
  rating_scfm?: UnitValue | null;
  rating_pass?: boolean | null;
};

export type MassClosureOutputs = {
  dry_mass_base: UnitValue;
  tank_mass_total: UnitValue;
  pressurant_gas_mass: UnitValue;
  copv_mass?: UnitValue | null;
  pressurant_system_mass: UnitValue;
  wet_mass: UnitValue;
  wet_mass_margin?: UnitValue | null;
  twr_initial: number;
  twr_final: number;
  twr_initial_target?: number | null;
  twr_final_target?: number | null;
  twr_target_pass?: boolean | null;
};

export type ChimpFlightParity = {
  duration_s: number;
  wet_mass_kg: number;
  dry_mass_kg: number;
  propellant_mass_kg: number;
  fuel_mass_kg: number;
  ox_mass_kg: number;
  mdot_avg_kg_s: number;
  max_accel_up_m_s2: number;
  max_accel_down_m_s2: number;
  t_req_max_up_s: number;
  t_req_max_down_s: number;
  max_up_vel_to_0: number;
  max_down_vel_to_0: number;
  vel_dist_up: number;
  vel_up_dur: number;
  vel_dist_down: number;
  vel_down_dur: number;
  flight_case_1_time_s: number;
  flight_case_2_time_s: number;
};

export type ChimpTankParity = {
  name: string;
  volume_m3: number;
  volume_l: number;
  volume_ft3: number;
  sphere_equiv_diameter_in: number;
  thickness_sph_in: number;
  thickness_cyl_in: number;
  inner_diameter_in: number;
  inner_radius_m: number;
  outer_radius_m: number;
  height_in: number;
  height_ft: number;
  mass_kg: number;
};

export type ChimpPressurantParity = {
  copv_total_l_isentropic: number;
  gas_mass_isentropic_kg: number;
  copv_total_l_isenthalpic: number;
  gas_mass_isenthalpic_kg: number;
  copv_wall_thickness_in: number;
  t_actual_r: number;
  fuel_req_ft3_isentropic: number;
  ox_req_ft3_isentropic: number;
  fuel_req_ft3_isenthalpic: number;
  ox_req_ft3_isenthalpic: number;
};

export type ChimpRegulatorParity = {
  fuel_cfm: number;
  ox_cfm: number;
  fuel_scfm: number;
  ox_scfm: number;
  total_scfm: number;
};

export type ChimpMassClosureParity = {
  dry_without_tanks_kg: number;
  available_dry_mass_kg: number;
};

export type ChimpLanderOutputs = {
  flight: ChimpFlightParity;
  fuel_tank: ChimpTankParity;
  ox_tank: ChimpTankParity;
  pressurant: ChimpPressurantParity;
  regulator: ChimpRegulatorParity;
  mass_closure: ChimpMassClosureParity;
};

export type SizingOutputs = {
  tanks: TankOutput[];
  warnings: string[];
  performance: PerformanceOutputs;
  pressurant: PressurantSummaryOutputs;
  regulator: RegulatorOutputs;
  mass_closure: MassClosureOutputs;
  chimp?: ChimpLanderOutputs | null;
};

export type SizingResponse = {
  outputs: SizingOutputs;
};

export type SimTimeSeries = {
  time_s: number[];
  altitude_m: number[];
  velocity_m_s: number[];
  acceleration_m_s2: number[];
  thrust_n: number[];
  throttle: number[];
  mass_kg: number[];
  fuel_kg: number[];
  ox_kg: number[];
  copv_pressure_pa: number[];
  pressurant_mass_kg: number[];
  twr: number[];
  mass_flow_kg_s: number[];
};

export type SimEvents = {
  touchdown_time_s?: number | null;
  depletion_time_s?: number | null;
  violations: string[];
  max_accel_m_s2?: number | null;
  max_velocity_m_s?: number | null;
  min_fuel_kg?: number | null;
  min_ox_kg?: number | null;
  min_pressurant_pressure_pa?: number | null;
  min_twr?: number | null;
  max_twr?: number | null;
  fuel_reserve_time_s?: number | null;
  ox_reserve_time_s?: number | null;
  pressurant_lower_time_s?: number | null;
};

export type SimulationOutputs = {
  series: SimTimeSeries;
  events: SimEvents;
};

export type SimulationResponse = {
  outputs: SimulationOutputs;
};
