from __future__ import annotations

from typing import Optional

from .schemas import (
    SimulationRequest,
    SimulationResponse,
    SimulationOutputs,
    SimEvents,
    SimTimeSeries
)
from .storage import load_table
from .units import convert_value

G0 = 9.80665
GUIDANCE_KP_Z = 0.6
GUIDANCE_KP_V = 0.8


def _find_gas(name: str) -> Optional[dict]:
    gases = load_table("gases").get("rows", [])
    for row in gases:
        if row.get("name") == name:
            return row
    return None


def _build_schedule(segments) -> list[tuple[float, float]]:
    timeline = []
    t_cursor = 0.0
    for seg in segments:
        duration = convert_value(seg.duration.value, seg.duration.unit, "s")
        t_cursor += max(duration, 0.0)
        timeline.append((t_cursor, seg.throttle))
    return timeline


def _throttle_at(t: float, schedule: list[tuple[float, float]]) -> float:
    for end_t, throttle in schedule:
        if t <= end_t:
            return throttle
    return 0.0


def run_simulation(payload: SimulationRequest) -> SimulationResponse:
    inputs = payload.inputs

    mode = inputs.simulation.mode if hasattr(inputs.simulation, "mode") and inputs.simulation.mode else "schedule"
    dt = convert_value(inputs.simulation.dt.value, inputs.simulation.dt.unit, "s")
    max_time = convert_value(inputs.simulation.max_time.value, inputs.simulation.max_time.unit, "s")
    if dt <= 0.0:
        raise ValueError("Simulation time step must be > 0")
    if max_time <= 0.0:
        raise ValueError("Simulation max time must be > 0")
    gravity = convert_value(inputs.simulation.gravity.value, inputs.simulation.gravity.unit, "m/s^2")

    dry_mass = convert_value(inputs.vehicle.dry_mass.value, inputs.vehicle.dry_mass.unit, "kg")
    initial_fuel_mass = convert_value(inputs.propellants.fuel_mass.value, inputs.propellants.fuel_mass.unit, "kg")
    initial_ox_mass = convert_value(inputs.propellants.ox_mass.value, inputs.propellants.ox_mass.unit, "kg")
    fuel_mass = initial_fuel_mass
    ox_mass = initial_ox_mass
    total_mass = dry_mass + fuel_mass + ox_mass

    if inputs.vehicle.initial_wet_mass:
        total_mass = convert_value(
            inputs.vehicle.initial_wet_mass.value,
            inputs.vehicle.initial_wet_mass.unit,
            "kg"
        )

    fuel_density = convert_value(inputs.propellants.fuel_density.value, inputs.propellants.fuel_density.unit, "kg/m^3")
    ox_density = convert_value(inputs.propellants.ox_density.value, inputs.propellants.ox_density.unit, "kg/m^3")

    thrust_min = convert_value(inputs.propulsion.thrust_min.value, inputs.propulsion.thrust_min.unit, "N")
    thrust_max = convert_value(inputs.propulsion.thrust_max.value, inputs.propulsion.thrust_max.unit, "N")
    isp = convert_value(inputs.propulsion.isp.value, inputs.propulsion.isp.unit, "s")
    mixture_ratio = max(inputs.propulsion.mixture_ratio, 1e-6)

    schedule = _build_schedule(inputs.simulation.segments) if mode == "schedule" else []

    z = convert_value(inputs.simulation.initial_altitude.value, inputs.simulation.initial_altitude.unit, "m")
    v = convert_value(inputs.simulation.initial_velocity.value, inputs.simulation.initial_velocity.unit, "m/s")
    target_altitude = convert_value(inputs.mission.target_altitude.value, inputs.mission.target_altitude.unit, "m")
    hover_time = convert_value(inputs.mission.hover_time.value, inputs.mission.hover_time.unit, "s")

    max_accel_up = convert_value(
        inputs.mission.constraints.max_accel_up.value,
        inputs.mission.constraints.max_accel_up.unit,
        "m/s^2"
    )
    max_accel_down = convert_value(
        inputs.mission.constraints.max_accel_down.value,
        inputs.mission.constraints.max_accel_down.unit,
        "m/s^2"
    )
    max_vel_up = convert_value(
        inputs.mission.constraints.max_vel_up.value,
        inputs.mission.constraints.max_vel_up.unit,
        "m/s"
    )
    max_vel_down = convert_value(
        inputs.mission.constraints.max_vel_down.value,
        inputs.mission.constraints.max_vel_down.unit,
        "m/s"
    )

    # Pressurant model (regulated or blowdown, ideal-gas/isothermal or isentropic)
    gas_r = convert_value(inputs.pressurant.gas_constant.value, inputs.pressurant.gas_constant.unit, "J/(kg*K)")
    copv_volume = convert_value(inputs.pressurant.copv_volume.value, inputs.pressurant.copv_volume.unit, "m^3")
    copv_temp = convert_value(inputs.pressurant.initial_temperature.value, inputs.pressurant.initial_temperature.unit, "K")
    copv_pressure_initial = convert_value(
        inputs.pressurant.initial_pressure.value,
        inputs.pressurant.initial_pressure.unit,
        "Pa"
    )
    copv_pressure = copv_pressure_initial
    regulator_pressure = convert_value(inputs.pressurant.regulator_setpoint.value, inputs.pressurant.regulator_setpoint.unit, "Pa")
    pressurant_lower = convert_value(inputs.pressurant.lower_limit.value, inputs.pressurant.lower_limit.unit, "Pa")
    pressurant_mode = inputs.pressurant.sizing_method
    pressurant_scheme = inputs.pressurant.scheme
    gas_gamma = inputs.pressurant.gas_gamma
    if gas_gamma is None:
        gas_row = _find_gas(inputs.pressurant.gas)
        if gas_row and gas_row.get("gamma"):
            gas_gamma = gas_row["gamma"]
    if gas_gamma is None:
        gas_gamma = 1.4

    fuel_reserve_fraction = max(inputs.propellants.fuel_reserve_fraction, 0.0) + max(inputs.propellants.fuel_unusable_fraction, 0.0)
    ox_reserve_fraction = max(inputs.propellants.ox_reserve_fraction, 0.0) + max(inputs.propellants.ox_unusable_fraction, 0.0)
    fuel_reserve_mass = initial_fuel_mass * min(fuel_reserve_fraction, 1.0)
    ox_reserve_mass = initial_ox_mass * min(ox_reserve_fraction, 1.0)

    pressurant_mass_initial = copv_pressure * copv_volume / (gas_r * copv_temp)
    pressurant_mass = pressurant_mass_initial

    time_series = {
        "time_s": [],
        "altitude_m": [],
        "velocity_m_s": [],
        "acceleration_m_s2": [],
        "thrust_n": [],
        "throttle": [],
        "mass_kg": [],
        "fuel_kg": [],
        "ox_kg": [],
        "copv_pressure_pa": [],
        "pressurant_mass_kg": [],
        "twr": [],
        "mass_flow_kg_s": []
    }

    events = SimEvents()
    steps = int(max_time / dt) + 1
    max_accel = 0.0
    max_vel = 0.0
    min_fuel = fuel_mass
    min_ox = ox_mass
    min_pressurant = copv_pressure
    min_twr = float("inf")
    max_twr = 0.0
    violations_recorded: set[str] = set()
    prev_fuel_mass = fuel_mass
    prev_ox_mass = ox_mass
    guidance_state = "ascend"
    hover_remaining = hover_time

    for step in range(steps):
        t = step * dt
        if mode == "auto":
            if guidance_state == "ascend" and z >= target_altitude:
                guidance_state = "hover"
                hover_remaining = hover_time
            elif guidance_state == "hover":
                hover_remaining = max(hover_remaining - dt, 0.0)
                if hover_remaining <= 0.0:
                    guidance_state = "descend"
            elif guidance_state == "descend" and z <= 0.0 and t > 0.0:
                guidance_state = "done"

            if guidance_state == "hover":
                z_target = target_altitude
                v_cmd = 0.0
            else:
                z_target = target_altitude if guidance_state == "ascend" else 0.0
                v_cmd = GUIDANCE_KP_Z * (z_target - z)
                v_cmd = min(max(v_cmd, -max_vel_down), max_vel_up)
                if guidance_state == "ascend":
                    v_cmd = max(v_cmd, 0.0)
                if guidance_state == "descend":
                    v_cmd = min(v_cmd, 0.0)

            a_cmd = GUIDANCE_KP_V * (v_cmd - v)
            a_cmd = min(max(a_cmd, -max_accel_down), max_accel_up)
            thrust_cmd = total_mass * (gravity + a_cmd)
            if thrust_max > thrust_min:
                throttle = (thrust_cmd - thrust_min) / (thrust_max - thrust_min)
            else:
                throttle = 0.0
            if thrust_cmd > thrust_max + 1e-6 and "thrust_max" not in violations_recorded:
                events.violations.append(f"Thrust max saturated at t={t:.2f}s")
                violations_recorded.add("thrust_max")
            if thrust_cmd < thrust_min - 1e-6 and thrust_min > 0 and "thrust_min" not in violations_recorded:
                events.violations.append(f"Thrust min too high at t={t:.2f}s")
                violations_recorded.add("thrust_min")
            throttle = min(max(throttle, 0.0), 1.0)
        else:
            throttle = _throttle_at(t, schedule)
        thrust = 0.0 if throttle <= 0.0 else thrust_min + throttle * (thrust_max - thrust_min)
        mdot = thrust / (isp * G0) if thrust > 0.0 else 0.0

        fuel_mdot = mdot / (1.0 + mixture_ratio)
        ox_mdot = mdot - fuel_mdot

        fuel_mass = max(fuel_mass - fuel_mdot * dt, 0.0)
        ox_mass = max(ox_mass - ox_mdot * dt, 0.0)

        if fuel_mass == 0.0 or ox_mass == 0.0:
            if events.depletion_time_s is None:
                events.depletion_time_s = t
            thrust = 0.0
            mdot = 0.0

        total_mass = max(dry_mass + fuel_mass + ox_mass, dry_mass)
        accel = (thrust - total_mass * gravity) / total_mass
        v = v + accel * dt
        z = z + v * dt

        fuel_used_step = max(prev_fuel_mass - fuel_mass, 0.0)
        ox_used_step = max(prev_ox_mass - ox_mass, 0.0)
        displaced_volume = fuel_used_step / fuel_density + ox_used_step / ox_density

        if pressurant_scheme == "regulated":
            tank_pressure = regulator_pressure if copv_pressure >= regulator_pressure else copv_pressure
        else:
            tank_pressure = copv_pressure

        if pressurant_mode == "isentropic" and pressurant_mass_initial > 0:
            temp_current = copv_temp * (pressurant_mass / pressurant_mass_initial) ** (gas_gamma - 1.0)
        else:
            temp_current = copv_temp

        pressurant_mass_used = 0.0
        if displaced_volume > 0 and tank_pressure > 0 and gas_r > 0 and temp_current > 0:
            pressurant_mass_used = tank_pressure * displaced_volume / (gas_r * temp_current)
        pressurant_mass = max(pressurant_mass - pressurant_mass_used, 0.0)

        if pressurant_mode == "isentropic" and pressurant_mass_initial > 0:
            copv_pressure = copv_pressure_initial * (pressurant_mass / pressurant_mass_initial) ** gas_gamma
        else:
            copv_pressure = pressurant_mass * gas_r * copv_temp / copv_volume

        prev_fuel_mass = fuel_mass
        prev_ox_mass = ox_mass
        twr = thrust / (total_mass * gravity) if total_mass > 0 else 0.0

        max_accel = max(max_accel, abs(accel))
        max_vel = max(max_vel, abs(v))
        min_fuel = min(min_fuel, fuel_mass)
        min_ox = min(min_ox, ox_mass)
        min_pressurant = min(min_pressurant, copv_pressure)
        min_twr = min(min_twr, twr)
        max_twr = max(max_twr, twr)

        if accel > max_accel_up and "max_accel_up" not in violations_recorded:
            events.violations.append(f"Acceleration exceeded max up at t={t:.2f}s")
            violations_recorded.add("max_accel_up")
        if accel < -max_accel_down and "max_accel_down" not in violations_recorded:
            events.violations.append(f"Acceleration exceeded max down at t={t:.2f}s")
            violations_recorded.add("max_accel_down")
        if v > max_vel_up and "max_vel_up" not in violations_recorded:
            events.violations.append(f"Velocity exceeded max up at t={t:.2f}s")
            violations_recorded.add("max_vel_up")
        if v < -max_vel_down and "max_vel_down" not in violations_recorded:
            events.violations.append(f"Velocity exceeded max down at t={t:.2f}s")
            violations_recorded.add("max_vel_down")
        if pressurant_scheme == "regulated" and copv_pressure < regulator_pressure and "regulator_limit" not in violations_recorded:
            events.violations.append(f"COPV below regulator setpoint at t={t:.2f}s")
            violations_recorded.add("regulator_limit")
        if copv_pressure < pressurant_lower and "pressurant_low" not in violations_recorded:
            events.violations.append(f"Pressurant below lower limit at t={t:.2f}s")
            violations_recorded.add("pressurant_low")
            events.pressurant_lower_time_s = t

        if fuel_mass <= fuel_reserve_mass and "fuel_reserve" not in violations_recorded:
            events.violations.append(f"Fuel reserve threshold reached at t={t:.2f}s")
            violations_recorded.add("fuel_reserve")
            events.fuel_reserve_time_s = t

        if ox_mass <= ox_reserve_mass and "ox_reserve" not in violations_recorded:
            events.violations.append(f"Ox reserve threshold reached at t={t:.2f}s")
            violations_recorded.add("ox_reserve")
            events.ox_reserve_time_s = t

        time_series["time_s"].append(t)
        time_series["altitude_m"].append(z)
        time_series["velocity_m_s"].append(v)
        time_series["acceleration_m_s2"].append(accel)
        time_series["thrust_n"].append(thrust)
        time_series["throttle"].append(throttle)
        time_series["mass_kg"].append(total_mass)
        time_series["fuel_kg"].append(fuel_mass)
        time_series["ox_kg"].append(ox_mass)
        time_series["copv_pressure_pa"].append(copv_pressure)
        time_series["pressurant_mass_kg"].append(pressurant_mass)
        time_series["twr"].append(twr)
        time_series["mass_flow_kg_s"].append(mdot)

        if z <= 0.0 and t > 0.0:
            events.touchdown_time_s = t
            if inputs.mission.touchdown_velocity:
                touchdown_limit = convert_value(
                    inputs.mission.touchdown_velocity.value,
                    inputs.mission.touchdown_velocity.unit,
                    "m/s"
                )
                if abs(v) > touchdown_limit and "touchdown_velocity" not in violations_recorded:
                    events.violations.append(f"Touchdown velocity exceeded at t={t:.2f}s")
                    violations_recorded.add("touchdown_velocity")
            break
        if t >= max_time:
            break

    events.max_accel_m_s2 = max_accel if max_accel != 0.0 else None
    events.max_velocity_m_s = max_vel if max_vel != 0.0 else None
    events.min_fuel_kg = min_fuel
    events.min_ox_kg = min_ox
    events.min_pressurant_pressure_pa = min_pressurant
    events.min_twr = min_twr if min_twr != float("inf") else None
    events.max_twr = max_twr if max_twr != 0.0 else None

    return SimulationResponse(
        outputs=SimulationOutputs(
            series=SimTimeSeries(**time_series),
            events=events
        )
    )
