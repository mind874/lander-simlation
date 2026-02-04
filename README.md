# Lander Sizing + Flight Simulation (Desktop)

Monorepo scaffold for the Electron (React/TypeScript) desktop UI and a local Python (FastAPI) compute engine.

## Theory and Models (primary reference)

This app is an engineering-estimate tool. The models below define what the sizing engine and simulation compute. If any model or equation changes in code, update this section and `docs/THEORY.md` at the same time.

### 1) Scope, assumptions, and conventions
- 1D vertical motion only (no lateral or attitude dynamics).
- Constant gravity g (user-set), no aerodynamic drag.
- Propellant properties treated as constant over a run (density, temperature).
- Tanks are thin-walled unless noted; warn when r/t < 10.
- Pressurant is ideal-gas; COPV blowdown can be isothermal or isentropic.
- Internal storage is SI; parity sizing intentionally uses mixed units.
- Sign convention: up is positive (v > 0, a > 0).
- Chimp Lander parity preserves spreadsheet math even if dimensionally odd.

### 2) Units and conversion fidelity (parity mode)
All parity calculations use explicit constants and do not round intermediate values.

```
inch_to_m = 0.0254
ft_to_m = 0.3048
m3_to_ft3 = 35.31466672148859
psi_to_Pa = 6894.757293168
K_to_R = 9.0 / 5.0
g0_parity = 9.81
```

Simulation uses:
- g (user input) for dynamics
- g0_sim = 9.80665 for Isp mass flow

### 3) Core propulsion relations
Rocket thrust (ideal):
```
T = mdot * Ve + Ae * (pe - p0)
```

Specific impulse:
```
Isp = T / (mdot * g0)
mdot = T / (Isp * g0)
```

Thrust-to-weight ratio:
```
TWR = T / (m * g0)
```

### 4) Delta-v and impulse (engineering context)
Ideal rocket equation (constant Isp):
```
delta_v = Isp * g0 * ln(m0 / mf)
```

Total impulse (constant Isp approximation):
```
Itotal = Isp * g0 * m_propellant
```

### 5) Chimp Lander parity sizing (Excel fidelity)
All formulas below match `backend/app/chimp_lander_parity.py` and the "Chimp Lander" spreadsheet. Mixed units are preserved and not "fixed."

#### 5.1 Mass closure from TWR + thrust
```
wet_mass_kg = Tmax_N / (twr_initial * g0)
dry_mass_kg = Tmin_N / (twr_final * g0)
prop_mass_kg = wet_mass_kg - dry_mass_kg

ox_mass_kg = prop_mass_kg * (OF / (1 + OF))
fuel_mass_kg = prop_mass_kg - ox_mass_kg
```

#### 5.2 Duration from average mdot
```
mdot_avg = (mdot_min + mdot_max) / 2
duration_s = prop_mass_kg / mdot_avg
```

#### 5.3 Max accelerations and time-to-velocity
```
a_up = (Tmax - wet_mass * g0) / wet_mass
a_down = (Tmin - dry_mass * g0) / dry_mass

t_req_max_up = v_up / a_up
t_req_max_down = -v_down / a_down
```

#### 5.4 Flight specification block (kept as in sheet)
```
max_up_vel_to_0 = -v_up / a_down
max_down_vel_to_0 = -v_down / a_up

vel_dist_up = altitude - (max_up_vel_to_0 - max_down_vel_to_0)
vel_up_dur = vel_dist_up / v_up

vel_dist_down = altitude + (max_down_vel_to_0 - max_up_vel_to_0)
vel_down_dur = vel_dist_down / v_down

flight_case_1_time = t_req_max_up + t_req_max_down + vel_up_dur + vel_down_dur + hover_case1
flight_case_2_time = t_req_max_up + t_req_max_down + vel_up_dur + vel_down_dur + hover_case2
```

#### 5.5 Tank volumes (from propellant mass + density)
```
fuel_vol_m3 = fuel_mass_kg / fuel_density
ox_vol_m3 = ox_mass_kg / ox_density

fuel_vol_L = fuel_vol_m3 * 1000
ox_vol_L = ox_vol_m3 * 1000
fuel_vol_ft3 = fuel_vol_m3 * m3_to_ft3
ox_vol_ft3 = ox_vol_m3 * m3_to_ft3
```

#### 5.6 Tank geometry, thickness, and mass (psi + inches)
Sphere-equivalent diameter:
```
diam_in = ((vol_m3 * 6 / pi) ** (1/3)) / inch_to_m
```

Thickness (thin-wall, Excel style):
```
t_sph_in = FoS * (MEOP_psi - Patm_psia) * (diam_in / 2) / (2 * yield_strength_psi)
t_cyl_in = FoS * (MEOP_psi - Patm_psia) * (OD_in / 2) / (2 * yield_strength_psi)
```

Inner/outer radii and tank height:
```
ID_in = OD_in - 2 * t_sph_in
IR_m = (ID_in / 2) * inch_to_m
OR_m = (OD_in / 2) * inch_to_m

height_in = (vol_ft3 * 12^3) / (pi * (ID_in/2)^2)
height_ft = height_in / 12
```

Tank mass estimate (includes Excel factor 1.5):
```
tank_mass_kg =
  (pi*OR_m^2 - pi*IR_m^2) * (height_in*inch_to_m) * rho_material_kgm3 * 1.5
```

#### 5.7 Pressurant sizing (isentropic + isenthalpic)
Pressurant pressures:
```
P_usable = P_init - P_low
P_avg = (P_usable + P_low) / 2
```

Isentropic volume requirement:
```
fuel_req_ft3 = fuel_vol_ft3 / (fuel_MEOP / P_usable) ** (-1/gamma)
ox_req_ft3 = ox_vol_ft3 / (ox_MEOP / P_usable) ** (-1/gamma)

copv_total_L_isentropic = (fuel_req_ft3 + ox_req_ft3) / m3_to_ft3 * 1000
gas_mass_isentropic = (P_init*psi_to_Pa) * (copv_total_L_isentropic/1000) / (R_gas * T_K)
```

Regulator temperature correction (JT):
```
MEOP_avg = (fuel_MEOP + ox_MEOP) / 2
T_actual_R = T_standard_R + JT_R_per_psi * (MEOP_avg - P_avg)
```

Isenthalpic volume requirement:
```
fuel_req_ft3_isenthalpic = fuel_req_ft3 * (T_actual_R / T_standard_R) ** (1/(1-gamma))
ox_req_ft3_isenthalpic = ox_req_ft3 * (T_actual_R / T_standard_R) ** (1/(1-gamma))

copv_total_L_isenthalpic =
  ((fuel_req_ft3_isenthalpic + ox_req_ft3_isenthalpic) / m3_to_ft3) * 1000
gas_mass_isenthalpic =
  (P_init*psi_to_Pa) * (copv_total_L_isenthalpic/1000) / (R_gas * T_K)
```

COPV wall thickness (thin-wall, Excel style):
```
copv_wall_t_in = COPV_FoS * (P_init - Patm) * COPV_OD_in / (2 * yield_strength_psi)
```

#### 5.8 Regulator flow (SCFM)
Volumetric flow at max mdot:
```
fuel_mdot = mdot_max / (1 + OF)
ox_mdot = mdot_max * OF / (1 + OF)

fuel_CFM = ((fuel_mdot / fuel_density) * 60) * m3_to_ft3
ox_CFM = ((ox_mdot / ox_density) * 60) * m3_to_ft3
```

Convert to SCFM:
```
fuel_SCFM = fuel_CFM * (fuel_MEOP / P_std) * (T_std / T_actual)
ox_SCFM = ox_CFM * (ox_MEOP / P_std) * (T_std / T_actual)
SCFM_total = fuel_SCFM + ox_SCFM
```

#### 5.9 Available dry mass (parity)
```
dry_without_tanks = dry_mass - gas_mass_isenthalpic
available_dry_mass = dry_without_tanks - (fuel_tank_mass + ox_tank_mass)
```

### 6) 1D vertical simulation (engineering estimate)
State variables:
- altitude z
- velocity v
- acceleration a

Semi-implicit Euler integration (fixed dt):
```
a = (T - m * g) / m
v = v + a * dt
z = z + v * dt
```

Mass flow:
```
mdot = T / (Isp * g0_sim)
fuel_mdot = mdot / (1 + OF)
ox_mdot = mdot - fuel_mdot
```

Event detection:
- touchdown when z <= 0
- propellant depletion when fuel or ox reaches 0
- pressurant below lower limit
- accel/velocity limit violations

### 7) Auto guidance (schedule-free)
When `simulation.mode = "auto"`, throttle is computed each timestep by a simple state machine and bounded controller:

States:
- ASCEND -> HOVER -> DESCEND -> DONE

Controller:
```
v_cmd = clamp(kp_z * (z_target - z), -v_down_max, +v_up_max)
a_cmd = clamp(kp_v * (v_cmd - v), -a_down_max, +a_up_max)
T_cmd = m * (g + a_cmd)
throttle = clamp((T_cmd - T_min) / (T_max - T_min), 0, 1)
```

This is deliberately simple and deterministic for repeatable trade studies.

### 8) Pressurant model used in simulation
The simulation tracks COPV pressure and pressurant mass as propellant volume is displaced.

Regulated mode:
- Tank pressure = regulator setpoint while COPV pressure is above setpoint.
- Below setpoint, tank pressure follows COPV pressure.

Blowdown mode:
- Tank pressure follows COPV pressure for the entire run.

Isothermal COPV (default):
```
P = m * R * T / V
```

Isentropic COPV (optional):
```
P = P0 * (m / m0) ^ gamma
```

Pressurant mass usage per step (ideal gas):
```
dm = (tank_pressure * displaced_volume) / (R * T)
```

### 9) Model validity limits (engineering guidance)
These limits are not failures; they are warnings that results may be less reliable and should be validated with higher-fidelity tools.

- Thin-wall tank sizing assumes r/t > 10. When r/t <= 10, use thick-wall formulas or FEA.
- Ideal-gas COPV blowdown ignores heat transfer, regulator dynamics, and two-phase effects.
- No aerodynamic drag or atmospheric variation is modeled.
- No slosh, feedline losses, or injector pressure drops are modeled.
- Guidance is open-loop PD (not optimal control), so hover/landing precision is limited.
- Constant Isp and mixture ratio are assumed across throttle and time.

### 10) Physics visual overview
```
Inputs -> Sizing (parity or engineering) -> Simulation -> Playback/Plots

Sizing:
  TWR targets + thrust + Isp + OF
        |
        v
  Mass closure -> propellant split -> tank volumes
        |
        v
  Tank thickness/mass + COPV sizing + regulator SCFM

Simulation:
  Throttle (auto/schedule) -> Thrust -> mdot -> mass
                          \-> Accel -> Vel -> Altitude
  Pressurant: displaced volume -> COPV pressure + gas mass
```

### 11) Symbols glossary (most-used)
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

## Structure
- `apps/desktop` – Electron + React renderer and main process.
- `backend` – FastAPI service for sizing + simulation.
- `shared` – Shared schemas / sample project files.

## Using the app (local)
1) Run `./run.sh` (one command setup + run).
2) When the app opens, edit Scenario Inputs in the left panel.
3) Click "Run sizing" and "Run simulation".
4) Use the playback toolbar to scrub and compare plots.
5) Save projects from the File menu (when enabled in your build).

## Screenshots (add your current UI)
Place images in `docs/images/` and keep names stable so README stays accurate.

![App overview](docs/images/app-overview.svg)
![Simulation playback](docs/images/simulation-playback.svg)

## Quick start (dev)

### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e .
uvicorn app.main:create_app --factory --reload
```

### Desktop UI
```bash
cd apps/desktop
npm install
npm run dev
```

The Electron app expects the backend at `http://127.0.0.1:8000`.

## Notes
- The renderer loads the sample project from `shared/sample_project.json`.
- Set `VITE_BACKEND_URL` if the backend runs on a different port.
- Fonts are bundled locally in `apps/desktop/src/assets/fonts`.
- Theory & physics notes are mirrored in `docs/THEORY.md`.

## Run both (macOS/Linux)
```bash
./scripts/dev.sh
```

The script will use `backend/.venv` if it exists; otherwise ensure `uvicorn` is on your PATH.

## One command (setup + run)
```bash
./run.sh
```

## One command (first-time setup + run)
```bash
./scripts/first-run.sh
```

## Packaging (DMG + EXE)
Build the Python backend binary and the Electron app bundle:

```bash
cd apps/desktop
npm run dist
```

Artifacts land in `apps/desktop/dist-app/`:
- macOS: `.dmg`
- Windows: `.exe` installer

Notes:
- Builds are unsigned by default; macOS/Windows will show a warning on first launch.
- To sign/notarize later, add your Apple Developer ID or Windows code-signing certificate.
