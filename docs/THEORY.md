# Theory & Physics Notes (Lander Sizing + Simulation)

This document records the core equations, assumptions, and references used by the sizing and 1D flight simulation. **Whenever a formula or model changes in code, update this document at the same time.**

## 0) Scope, Assumptions, and Conventions

- 1D vertical motion only (no lateral/attitude dynamics).
- Constant gravity g (user-set), no aerodynamic drag.
- Propellant properties are treated as constant over the burn.
- Tanks are thin-walled unless otherwise specified (ri/t > 10).
- Pressurant model is simplified (ideal gas, regulated or blowdown COPV).
- Units are converted to SI internally; inputs/outputs may be mixed.
- **Chimp Lander parity mode:** exact spreadsheet math with mixed units and dimensionally odd fields is preserved. Do not “correct” parity equations.

Sign convention: Up is positive. Velocities/accelerations are reported with the same sign convention.

## 1) Engine Performance & Mass Flow

**Thrust equation (ideal rocket)**

T = m_dot * V_e + A_e (p_e - p_0)

- T: thrust
- m_dot: propellant mass flow rate
- V_e: effective exhaust velocity
- p_e, p_0: nozzle exit and ambient pressures
- A_e: nozzle exit area

Reference: NASA Glenn “Rocket Thrust Equation”.
https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/rocket-thrust-equation/

**Specific impulse**

Isp = T / (m_dot * g0)

Reference: NASA Glenn “Specific Impulse”.
https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/specific-impulse/

**Mass flow from thrust (constant Isp)**

m_dot = T / (Isp * g0)

Derived directly from the Isp definition above.

**Thrust-to-weight ratio**

TWR = T / (m * g0)

**Total impulse (constant Isp approximation)**

It_available ≈ Isp * g0 * m_propellant

This approximation is used for quick sizing and assumes constant Isp.

## 2) Ideal Rocket Equation (Delta‑V)

Δv = V_e * ln(m0 / mf) = Isp * g0 * ln(m0 / mf)

Reference: NASA Glenn “Ideal Rocket Equation”.
https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/ideal-rocket-equation/

Where:
- m0: initial mass (wet)
- mf: final mass (dry)

## 3) Tank Sizing (Thin‑Wall Pressure Vessels)

**Thin‑wall validity**

Thin‑wall formulas are valid when r/t > 10 (inner radius to wall thickness). If r/t < 10, thick‑wall formulas should be used. Our sizing engine flags a warning when r/t < 10.

Reference: Strength of Materials – Thin‑Walled Pressure Vessels.
https://engineeringmechanicsoer.github.io/StrengthBook/Chapter%2013.html

**Cylindrical tank hoop stress** (thin‑wall assumption):

σ_hoop = p * r / t

**Cylindrical tank axial (longitudinal) stress** (closed ends):

σ_axial = p * r / (2 * t)

**Spherical tank hoop stress** (thin‑wall assumption):

σ = p * r / (2 * t)

Reference (thin‑walled pressure vessels summary):
https://engineeringmechanicsoer.github.io/StrengthBook/Chapter%2013.html

For sizing we solve for thickness t given MEOP and allowable stress (yield / FoS):

- Cylinder: t = p * r / σ_allow
- Sphere:   t = p * r / (2 * σ_allow)

## 4) Pressurant (Ideal Gas, Regulated)

**Ideal gas law**

p * V = m * R * T

Reference: NASA Glenn “Equation of State (Ideal Gas)”.
https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/equation-of-state/

For regulated tank pressurization (simplified):

m_required ≈ (P_reg * V_displaced) / (R * T)

Where V_displaced is the total propellant volume displaced.

**Pressurant modes implemented (COPV blowdown):**

- Ideal-gas (isothermal): P ∝ m, T = constant
- Isentropic (adiabatic blowdown in rigid COPV):
  P/P0 = (m/m0)^gamma, T/T0 = (m/m0)^(gamma-1)
- Isenthalpic: approximated as ideal-gas isothermal (JT effects ignored)

Reference (isentropic relation background):
https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/isentrophic-compression/
https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/isentropic-flow-equations-2/

**Deliverable pressurant mass fraction before lower limit:**

- Isothermal: 1 - (P_min / P_0)
- Isentropic: 1 - (P_min / P_0)^(1/gamma)

This model is intentionally simplified. It ignores heat transfer, regulator dynamics, and two‑phase effects. For more detailed pressurization behavior, see NASA pressurization modeling references:
https://ntrs.nasa.gov/citations/19990009082
https://ntrs.nasa.gov/citations/20000093952

## 5) Feed System Assumptions

The app currently assumes a **pressure‑fed** architecture with a regulator maintaining tank pressure (blowdown in the COPV). This aligns with standard pressure‑fed feed system design guidance.

Reference (pressurization system design/analysis context):
https://ntrs.nasa.gov/citations/20020050416
https://ntrs.nasa.gov/citations/20230010343

## 6) SCFM / ACFM Conversions

Standard cubic feet per minute (SCFM) is a volumetric flow at defined standard conditions of pressure and temperature. The app converts between actual volumetric flow and SCFM using the ideal gas law and the selected standard conditions.

SCFM = ACFM * (P_actual / P_std) * (T_std / T_actual)

Definition reference (SCFM) and note on standard conditions:
https://www.energy.ca.gov/sites/default/files/2021-05/CEC-600-2019-045.pdf

## 7) 1D Vertical Simulation Model

State vector:
- altitude z
- velocity v
- acceleration a

Update at fixed dt (semi-implicit Euler):

- a = (T - m * g) / m
- v = v + a * dt
- z = z + v * dt  (using updated v)

Mass depletion:

m_dot = T / (Isp * g0)

Propellant split (O/F):

m_dot_fuel = m_dot / (1 + O/F)

m_dot_ox = m_dot - m_dot_fuel

This is a deterministic, fixed‑step integrator intended for rapid trade studies, not high‑fidelity flight dynamics.

## 8) Constraints & Violations

The simulation flags violations for:
- Max upward/downward velocity
- Max upward/downward acceleration
- Pressurant pressure below lower limit
- Propellant reserve threshold crossings

These are tracked for quick “can we land?” sanity checks.

## 9) Auto Guidance (Schedule-Free)

When `simulation.mode = "auto"`, throttle is computed each timestep using a simple state machine and a bounded PD-style controller. This produces a reasonable ascent → hover → descent trajectory without hand-editing throttle segments.

State machine:
- ASCEND → HOVER when `z >= target_altitude`
- HOVER → DESCEND after `hover_time`
- DESCEND ends on touchdown

Controller:
- Position error: `z_error = z_target - z`
- Velocity command: `v_cmd = clamp(kp_z * z_error, -v_down_max, +v_up_max)`
- Acceleration command: `a_cmd = clamp(kp_v * (v_cmd - v), -a_down_max, +a_up_max)`
- Thrust command: `T_cmd = m * (g + a_cmd)`
- Throttle: `throttle = clamp((T_cmd - T_min) / (T_max - T_min), 0, 1)`

This guidance intentionally prioritizes transparency and repeatability over optimality.

## 10) Chimp Lander Parity Mode (Excel Fidelity)

Parity mode reproduces the “Chimp Lander” spreadsheet calculations *exactly*, including mixed units and fields that are dimensionally odd. This mode uses explicit conversion constants (inch_to_m, ft_to_m, m3_to_ft3, psi_to_Pa, K_to_R, g0 = 9.81) and does **not** round intermediate values.

Key parity steps (see `backend/app/chimp_lander_parity.py`):
- Wet/dry mass from thrust and TWR (mass closure).
- Propellant split from O/F.
- Duration from average mdot.
- “Flight Specifications” with max-up/down velocity-to-zero terms (kept as in sheet).
- Tank sizing in inches/psi with a 1.5x mass factor and Patm subtraction.
- Pressurant isentropic/isenthalpic blocks with JT temperature correction.
- Regulator SCFM from CFM with standard conditions in Rankine.

When we add a physics-correct mode, it must be gated behind a toggle to avoid breaking parity. 

## 11) Model Validity Limits (Engineering Guidance)

These limits are not failures; they are warnings that results may be less reliable and should be validated with higher-fidelity tools.

- Thin-wall tank sizing assumes r/t > 10. When r/t <= 10, use thick-wall formulas or FEA.
- Ideal-gas COPV blowdown ignores heat transfer, regulator dynamics, and two-phase effects.
- No aerodynamic drag or atmospheric variation is modeled.
- No slosh, feedline losses, or injector pressure drops are modeled.
- Guidance is open-loop PD (not optimal control), so hover/landing precision is limited.
- Constant Isp and mixture ratio are assumed across throttle and time.

## 12) Symbols Glossary (Most-Used)

```
T      = thrust [N]
mdot   = total propellant mass flow [kg/s]
Isp    = specific impulse [s]
Ve     = effective exhaust velocity [m/s]
m      = vehicle mass [kg]
m0     = initial (wet) mass [kg]
mf     = final (dry) mass [kg]
g, g0  = gravity [m/s^2]
z      = altitude [m]
v      = velocity [m/s]
a      = acceleration [m/s^2]
OF     = oxidizer-to-fuel mass ratio [-]
P      = pressure [Pa or psi]
T_K    = temperature [K]
R      = gas constant [J/(kg*K)]
gamma  = Cp/Cv [-]
```

## 13) Units and Standard Conditions (Quick Table)

```
Length: m, ft, in
Mass: kg, lb
Force: N, kN, lbf
Pressure: Pa, kPa, MPa, bar, psi/psia
Temperature: K, R
Flow: kg/s, ft^3/min (ACFM/SCFM)
```
