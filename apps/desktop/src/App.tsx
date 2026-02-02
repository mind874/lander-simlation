import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import sampleProject from '@shared/sample_project.json';
import PlaybackPanel from './PlaybackPanel';
import type {
  Project,
  Scenario,
  ScenarioInputs,
  SizingResponse,
  SimulationResponse,
  UnitValue,
  TankInput,
  ThrottleSegment
} from './types';
import { getJSON, postJSON } from './api';

const sections = ['Design', 'Materials & Gas Tables', 'Export'] as const;

const G0 = 9.80665;
const OVERLAY_PALETTE = ['#61f2c4', '#ffb048', '#9b8cff', '#ff6f91', '#5ab1ef', '#ffd166'];
const CUSTOM_OPTION = '__custom__';

const UNIT_GROUPS = {
  length: ['m', 'ft', 'in'],
  time: ['s', 'min'],
  mass: ['kg', 'lb'],
  force: ['N', 'kN', 'lbf'],
  pressure: ['Pa', 'kPa', 'MPa', 'bar', 'psi', 'psia'],
  velocity: ['m/s', 'ft/s'],
  accel: ['m/s^2', 'ft/s^2'],
  density: ['kg/m^3', 'lb/ft^3'],
  volume: ['m^3', 'L', 'ft^3'],
  temperature: ['K', 'R'],
  gas_constant: ['J/(kg*K)'],
  flow_rate: ['scfm'],
  mass_flow: ['kg/s', 'lb/s']
} as const;

type UnitGroup = keyof typeof UNIT_GROUPS;

const UNIT_FACTORS: Record<UnitGroup, Record<string, number>> = {
  length: { m: 1, ft: 0.3048, in: 0.0254 },
  time: { s: 1, min: 60 },
  mass: { kg: 1, lb: 0.45359237 },
  force: { N: 1, kN: 1000, lbf: 4.4482216153 },
  pressure: { Pa: 1, kPa: 1e3, MPa: 1e6, bar: 1e5, psi: 6894.757, psia: 6894.757 },
  velocity: { 'm/s': 1, 'ft/s': 0.3048 },
  accel: { 'm/s^2': 1, 'ft/s^2': 0.3048 },
  density: { 'kg/m^3': 1, 'lb/ft^3': 16.018463 },
  volume: { 'm^3': 1, L: 0.001, 'ft^3': 0.0283168466 },
  temperature: { K: 1, R: 5 / 9 },
  gas_constant: { 'J/(kg*K)': 1 },
  flow_rate: { scfm: 1 },
  mass_flow: { 'kg/s': 1, 'lb/s': 0.45359237 }
};

const formatNumber = (value: number, decimals = 2) =>
  Number.isFinite(value) ? value.toFixed(decimals) : '—';

const formatUnit = (value: UnitValue | null | undefined, decimals = 2) => {
  if (!value) return '—';
  return `${formatNumber(value.value, decimals)} ${value.unit}`;
};

const toMassKg = (value: UnitValue) => value.value * (UNIT_FACTORS.mass[value.unit] ?? 1);
const toForceN = (value: UnitValue) => value.value * (UNIT_FACTORS.force[value.unit] ?? 1);
const toPressurePa = (value: UnitValue) => value.value * (UNIT_FACTORS.pressure[value.unit] ?? 1);

const minValue = (values: number[]) =>
  values.reduce((min, current) => (current < min ? current : min), Number.POSITIVE_INFINITY);

const maxAbs = (values: number[]) =>
  values.reduce((max, current) => Math.max(max, Math.abs(current)), 0);

const convertValue = (value: number, fromUnit: string, toUnit: string, group: UnitGroup) => {
  if (fromUnit === toUnit) return value;
  const factors = UNIT_FACTORS[group];
  const fromFactor = factors[fromUnit];
  const toFactor = factors[toUnit];
  if (!fromFactor || !toFactor) return value;
  const valueInSI = value * fromFactor;
  return valueInSI / toFactor;
};

const convertUnitValue = (value: UnitValue, toUnit: string, group: UnitGroup): UnitValue => ({
  value: convertValue(value.value, value.unit, toUnit, group),
  unit: toUnit
});

const ensureUnitValue = (value: UnitValue | null | undefined, fallbackUnit: string): UnitValue =>
  value ?? { value: 0, unit: fallbackUnit };

const ensureNumber = (value: number | null | undefined, fallback = 0) =>
  value ?? fallback;

type UnitFieldProps = {
  label: string;
  value: UnitValue;
  units: UnitGroup;
  onChange: (next: UnitValue) => void;
  step?: number;
};

const UnitField = ({ label, value, units, onChange, step = 0.01 }: UnitFieldProps) => {
  const unitOptions = UNIT_GROUPS[units];
  const options = unitOptions.includes(value.unit as never)
    ? unitOptions
    : [...unitOptions, value.unit];
  const currentUnit = options.includes(value.unit as never) ? value.unit : options[0];

  return (
    <label className="unit-field">
      <span>{label}</span>
      <div className="unit-input">
        <input
          type="number"
          step={step}
          value={Number.isFinite(value.value) ? value.value : 0}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) {
              onChange({ ...value, value: next });
            }
          }}
        />
        <select
          value={currentUnit}
          onChange={(event) => onChange(convertUnitValue(value, event.target.value, units))}
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    </label>
  );
};

type NumberFieldProps = {
  label: string;
  value: number;
  onChange: (next: number) => void;
  step?: number;
};

const NumberField = ({ label, value, onChange, step = 0.01 }: NumberFieldProps) => (
  <label className="unit-field">
    <span>{label}</span>
    <div className="unit-input">
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) {
            onChange(next);
          }
        }}
      />
      <div className="unit-static">—</div>
    </div>
  </label>
);

const TextField = ({ label, value, onChange }: { label: string; value: string; onChange: (next: string) => void }) => (
  <label className="unit-field">
    <span>{label}</span>
    <div className="unit-input">
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="unit-static">—</div>
    </div>
  </label>
);

const SelectField = ({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: string;
  options: { label: string; value: string }[];
  onChange: (next: string) => void;
}) => (
  <label className="unit-field">
    <span>{label}</span>
    <div className="unit-input">
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <div className="unit-static">—</div>
    </div>
  </label>
);

type MaterialRow = {
  name: string;
  density_kg_m3: number;
  yield_strength_psi: number;
  ultimate_strength_psi?: number;
};

type GasRow = {
  name: string;
  gas_constant_j_kg_k: number;
  gamma: number;
  jt_r_per_psi: number;
};

type TablePayload<T> = {
  version: number;
  rows: T[];
};

type BackendStatus = {
  ready: boolean;
  url: string | null;
  error?: string | null;
};

export default function App() {
  const [active, setActive] = useState(0);
  const [project, setProject] = useState<Project | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [sizing, setSizing] = useState<SizingResponse | null>(null);
  const [simulations, setSimulations] = useState<Record<string, SimulationResponse>>({});
  const [overlayIds, setOverlayIds] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<BackendStatus | null>(null);
  const [backendChecking, setBackendChecking] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandIndex, setCommandIndex] = useState(0);
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const [materialsTable, setMaterialsTable] = useState<TablePayload<MaterialRow> | null>(null);
  const [gasesTable, setGasesTable] = useState<TablePayload<GasRow> | null>(null);
  const [tablesLoading, setTablesLoading] = useState(false);
  const [tablesSaving, setTablesSaving] = useState(false);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [railCollapsed, setRailCollapsed] = useState(false);

  useEffect(() => {
    const loaded = sampleProject as Project;
    setProject(loaded);
    setActiveScenarioId(loaded.scenarios[0]?.id ?? null);
    setOverlayIds(loaded.scenarios[0]?.id ? [loaded.scenarios[0].id] : []);
  }, []);

  useEffect(() => {
    if (!window.lander?.getBackendStatus) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const status = await window.lander?.getBackendStatus?.();
        if (!cancelled && status) {
          setBackendStatus(status);
        }
        if (!cancelled && status && !status.ready) {
          setTimeout(poll, 1000);
        }
      } catch {
        if (!cancelled) {
          setBackendStatus({ ready: false, url: null, error: 'Backend unreachable' });
        }
      }
    };
    poll();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (window.lander?.getBackendStatus && backendStatus && !backendStatus.ready) {
      return;
    }
    const loadTables = async () => {
      setTablesLoading(true);
      setTablesError(null);
      try {
        const [materials, gases] = await Promise.all([
          getJSON<TablePayload<MaterialRow>>('/tables/materials'),
          getJSON<TablePayload<GasRow>>('/tables/gases')
        ]);
        setMaterialsTable(materials);
        setGasesTable(gases);
      } catch (err) {
        setTablesError(err instanceof Error ? err.message : 'Failed to load tables.');
      } finally {
        setTablesLoading(false);
      }
    };

    loadTables();
  }, [backendStatus]);

  useEffect(() => {
    setCommandIndex(0);
  }, [commandQuery]);

  useEffect(() => {
    if (!commandOpen) return;
    const focusTimer = setTimeout(() => {
      commandInputRef.current?.focus();
    }, 0);
    return () => clearTimeout(focusTimer);
  }, [commandOpen]);

  const materialOptions = useMemo(() => materialsTable?.rows.map((row) => row.name) ?? [], [materialsTable]);
  const gasOptions = useMemo(() => gasesTable?.rows.map((row) => row.name) ?? [], [gasesTable]);

  const gasesByName = useMemo(() => {
    return new Map(gasesTable?.rows.map((row) => [row.name, row]) ?? []);
  }, [gasesTable]);

  const activeScenario = useMemo<Scenario | null>(() => {
    if (!project || !activeScenarioId) return null;
    return project.scenarios.find((scenario) => scenario.id === activeScenarioId) ?? null;
  }, [project, activeScenarioId]);

  const overlayScenarios = useMemo(() => {
    if (!project) return [];
    const set = new Set(overlayIds);
    return project.scenarios.filter((scenario) => set.has(scenario.id));
  }, [project, overlayIds]);

  const activeSimulation = useMemo(() => {
    if (!activeScenarioId) return null;
    return simulations[activeScenarioId] ?? null;
  }, [simulations, activeScenarioId]);

  const overlayData = useMemo(() => {
    return overlayScenarios
      .map((scenario, index) => {
        const sim = simulations[scenario.id]?.outputs.series;
        return sim
          ? {
              scenario,
              index,
              sim
            }
          : null;
      })
      .filter(Boolean) as { scenario: Scenario; index: number; sim: NonNullable<SimulationResponse['outputs']['series']> }[];
  }, [overlayScenarios, simulations]);

  const sectionSubtitle = useMemo(() => {
    const mapping: Record<string, string> = {
      Design: 'Edit inputs while monitoring outputs side by side.',
      'Materials & Gas Tables': 'Edit local tables for materials and gases.',
      Export: 'Generate CSV/plots and project reports.'
    };

    return mapping[sections[active]] ?? '';
  }, [active]);

  const activeSection = sections[active];
  const isDesign = activeSection === 'Design';
  const isTables = activeSection === 'Materials & Gas Tables';
  const isExport = activeSection === 'Export';
  const designIndex = sections.indexOf('Design');
  const tablesIndex = sections.indexOf('Materials & Gas Tables');
  const exportIndex = sections.indexOf('Export');

  const scrollToSection = useCallback(
    (sectionId: string) => {
      if (designIndex >= 0) {
        setActive(designIndex);
      }
      setTimeout(() => {
        const target = document.querySelector(`[data-section="${sectionId}"]`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 0);
    },
    [designIndex]
  );

  const commandItems = useMemo(() => {
    const items = [
      {
        id: 'design',
        label: 'Go to Design View',
        action: () => designIndex >= 0 && setActive(designIndex)
      },
      {
        id: 'tables',
        label: 'Open Materials & Gas Tables',
        action: () => tablesIndex >= 0 && setActive(tablesIndex)
      },
      {
        id: 'export',
        label: 'Open Export',
        action: () => exportIndex >= 0 && setActive(exportIndex)
      },
      { id: 'mission', label: 'Jump: Mission + Constraints', action: () => scrollToSection('mission') },
      { id: 'vehicle', label: 'Jump: Vehicle', action: () => scrollToSection('vehicle') },
      { id: 'propulsion', label: 'Jump: Propulsion', action: () => scrollToSection('propulsion') },
      { id: 'propellants', label: 'Jump: Propellants', action: () => scrollToSection('propellants') },
      { id: 'tanks', label: 'Jump: Tank Sizing', action: () => scrollToSection('tanks') },
      { id: 'pressurant', label: 'Jump: Pressurant', action: () => scrollToSection('pressurant') },
      { id: 'copv', label: 'Jump: COPV Structure', action: () => scrollToSection('copv') },
      { id: 'regulator', label: 'Jump: Regulator', action: () => scrollToSection('regulator') },
      { id: 'simulation', label: 'Jump: Simulation', action: () => scrollToSection('simulation') },
      { id: 'throttle', label: 'Jump: Throttle Schedule', action: () => scrollToSection('throttle') }
    ];

    const query = commandQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => item.label.toLowerCase().includes(query));
  }, [commandQuery, designIndex, exportIndex, scrollToSection, tablesIndex]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const isCommand = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (isCommand) {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }

      if (!commandOpen) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        setCommandOpen(false);
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (commandItems.length === 0) return;
        setCommandIndex((prev) => Math.min(prev + 1, commandItems.length - 1));
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (commandItems.length === 0) return;
        setCommandIndex((prev) => Math.max(prev - 1, 0));
        return;
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        if (commandItems.length === 0) return;
        const command = commandItems[commandIndex];
        if (command) {
          command.action();
          setCommandOpen(false);
          setCommandQuery('');
        }
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [commandItems, commandIndex, commandOpen]);

  useEffect(() => {
    setSizing(null);
  }, [activeScenarioId]);

  const updateScenarioInputs = (updater: (inputs: ScenarioInputs) => ScenarioInputs) => {
    if (!activeScenarioId) return;
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenarios: prev.scenarios.map((scenario) =>
          scenario.id === activeScenarioId
            ? {
                ...scenario,
                inputs: updater(scenario.inputs)
              }
            : scenario
        )
      };
    });
  };

  const retryBackend = async () => {
    if (!window.lander?.restartBackend) return;
    setBackendChecking(true);
    const status = await window.lander.restartBackend();
    setBackendStatus(status);
    setBackendChecking(false);
  };

  const handleSaveProject = async () => {
    if (!project || !window.lander?.saveProject) return;
    try {
      await window.lander.saveProject(project);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save project.');
    }
  };

  const handleLoadProject = async () => {
    if (!window.lander?.loadProject) return;
    try {
      const result = await window.lander.loadProject();
      if (result?.payload) {
        const loaded = result.payload as Project;
        setProject(loaded);
        setActiveScenarioId(loaded.scenarios[0]?.id ?? null);
        setOverlayIds(loaded.scenarios[0]?.id ? [loaded.scenarios[0].id] : []);
        setSizing(null);
        setSimulations({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project.');
    }
  };

  const applySizingToScenario = () => {
    if (!chimp) return;
    updateScenarioInputs((inputs) => ({
      ...inputs,
      vehicle: {
        ...inputs.vehicle,
        dry_mass: { value: chimp.flight.dry_mass_kg, unit: 'kg' },
        initial_wet_mass: { value: chimp.flight.wet_mass_kg, unit: 'kg' }
      },
      propellants: {
        ...inputs.propellants,
        fuel_mass: { value: chimp.flight.fuel_mass_kg, unit: 'kg' },
        ox_mass: { value: chimp.flight.ox_mass_kg, unit: 'kg' }
      },
      pressurant: {
        ...inputs.pressurant,
        copv_volume: { value: chimp.pressurant.copv_total_l_isenthalpic / 1000, unit: 'm^3' }
      }
    }));
  };

  const updateTank = (index: number, updater: (tank: TankInput) => TankInput) => {
    updateScenarioInputs((inputs) => ({
      ...inputs,
      tanks: inputs.tanks.map((tank, idx) => (idx === index ? updater(tank) : tank))
    }));
  };

  const updateSegment = (index: number, updater: (seg: ThrottleSegment) => ThrottleSegment) => {
    updateScenarioInputs((inputs) => ({
      ...inputs,
      simulation: {
        ...inputs.simulation,
        segments: inputs.simulation.segments.map((seg, idx) => (idx === index ? updater(seg) : seg))
      }
    }));
  };

  const addSegment = () => {
    updateScenarioInputs((inputs) => ({
      ...inputs,
      simulation: {
        ...inputs.simulation,
        segments: [
          ...inputs.simulation.segments,
          { duration: { value: 5, unit: 's' }, throttle: 0.5, label: 'New' }
        ]
      }
    }));
  };

  const removeSegment = (index: number) => {
    updateScenarioInputs((inputs) => ({
      ...inputs,
      simulation: {
        ...inputs.simulation,
        segments: inputs.simulation.segments.filter((_, idx) => idx !== index)
      }
    }));
  };

  const toggleOverlay = (scenarioId: string) => {
    setOverlayIds((prev) => {
      if (prev.includes(scenarioId)) {
        const next = prev.filter((id) => id !== scenarioId);
        if (next.length === 0 && activeScenarioId) {
          return [activeScenarioId];
        }
        return next;
      }
      return [...prev, scenarioId];
    });
  };

  const handleActiveScenarioChange = (nextId: string) => {
    setActiveScenarioId(nextId);
    setOverlayIds((prev) => (prev.includes(nextId) ? prev : [...prev, nextId]));
  };

  const duplicateScenario = () => {
    if (!project || !activeScenario) return;
    const clonedInputs = JSON.parse(JSON.stringify(activeScenario.inputs)) as ScenarioInputs;
    const baseName = `${activeScenario.name} Copy`;
    let name = baseName;
    let counter = 2;
    while (project.scenarios.some((scenario) => scenario.name === name)) {
      name = `${baseName} ${counter}`;
      counter += 1;
    }
    const id = `scenario-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const nextScenario: Scenario = {
      id,
      name,
      inputs: clonedInputs
    };
    setProject((prev) => (prev ? { ...prev, scenarios: [...prev.scenarios, nextScenario] } : prev));
    setActiveScenarioId(id);
    setOverlayIds((prev) => {
      const next = new Set(prev);
      if (activeScenario.id) {
        next.add(activeScenario.id);
      }
      next.add(id);
      return Array.from(next);
    });
  };

  const handleGasSelection = (nextGas: string) => {
    if (nextGas === CUSTOM_OPTION) {
      updateScenarioInputs((inputs) => ({
        ...inputs,
        pressurant: { ...inputs.pressurant, gas: inputs.pressurant.gas ?? '' }
      }));
      return;
    }
    const gasRow = gasesByName.get(nextGas);
    updateScenarioInputs((inputs) => ({
      ...inputs,
      pressurant: {
        ...inputs.pressurant,
        gas: nextGas,
        gas_constant: gasRow
          ? { value: gasRow.gas_constant_j_kg_k, unit: 'J/(kg*K)' }
          : inputs.pressurant.gas_constant,
        gas_gamma: gasRow ? gasRow.gamma : inputs.pressurant.gas_gamma
      }
    }));
  };

  const updateMaterialRow = (index: number, updater: (row: MaterialRow) => MaterialRow) => {
    setMaterialsTable((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: prev.rows.map((row, idx) => (idx === index ? updater(row) : row))
      };
    });
  };

  const updateGasRow = (index: number, updater: (row: GasRow) => GasRow) => {
    setGasesTable((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: prev.rows.map((row, idx) => (idx === index ? updater(row) : row))
      };
    });
  };

  const addMaterialRow = () => {
    setMaterialsTable((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: [
          ...prev.rows,
          { name: 'New Material', density_kg_m3: 0, yield_strength_psi: 0, ultimate_strength_psi: 0 }
        ]
      };
    });
  };

  const addGasRow = () => {
    setGasesTable((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: [...prev.rows, { name: 'New Gas', gas_constant_j_kg_k: 0, gamma: 1.4, jt_r_per_psi: 0 }]
      };
    });
  };

  const removeMaterialRow = (index: number) => {
    setMaterialsTable((prev) => {
      if (!prev) return prev;
      return { ...prev, rows: prev.rows.filter((_, idx) => idx !== index) };
    });
  };

  const removeGasRow = (index: number) => {
    setGasesTable((prev) => {
      if (!prev) return prev;
      return { ...prev, rows: prev.rows.filter((_, idx) => idx !== index) };
    });
  };

  const saveTables = async () => {
    if (!materialsTable || !gasesTable || tablesSaving) return;
    setTablesSaving(true);
    setTablesError(null);
    try {
      await postJSON('/tables/materials', materialsTable);
      await postJSON('/tables/gases', gasesTable);
    } catch (err) {
      setTablesError(err instanceof Error ? err.message : 'Failed to save tables.');
    } finally {
      setTablesSaving(false);
    }
  };

  const quickStats = useMemo(() => {
    if (!activeScenario) {
      return [
        { label: 'Wet Mass', value: '—' },
        { label: 'Dry Mass', value: '—' },
        { label: 'Propellant', value: '—' },
        { label: 'TWR @ lift', value: '—' }
      ];
    }

    const { vehicle, propellants, propulsion } = activeScenario.inputs;
    const dryMass = toMassKg(vehicle.dry_mass) * (1 + ensureNumber(vehicle.mass_growth_fraction));
    const fuelMass = toMassKg(propellants.fuel_mass);
    const oxMass = toMassKg(propellants.ox_mass);
    const wetMass = vehicle.initial_wet_mass
      ? toMassKg(vehicle.initial_wet_mass)
      : dryMass + fuelMass + oxMass;
    const thrustMax = toForceN(propulsion.thrust_max);
    const twr = wetMass > 0 ? thrustMax / (wetMass * G0) : 0;

    return [
      { label: 'Wet Mass', value: `${formatNumber(wetMass, 1)} kg` },
      { label: 'Dry Mass', value: `${formatNumber(dryMass, 1)} kg` },
      { label: 'Propellant', value: `${formatNumber(fuelMass + oxMass, 1)} kg` },
      { label: 'TWR @ lift', value: formatNumber(twr, 2) }
    ];
  }, [activeScenario]);

  const runSimulation = async () => {
    if (!project || isRunning) return;
    if (backendStatus && !backendStatus.ready) {
      setError('Backend is offline. Click “Retry Backend” and try again.');
      return;
    }
    setIsRunning(true);
    setError(null);

    try {
      const simResults: Record<string, SimulationResponse> = {};
      const scenarioIds = new Set([
        ...(activeScenarioId ? [activeScenarioId] : []),
        ...overlayIds
      ]);
      const scenariosToRun =
        scenarioIds.size > 0
          ? project.scenarios.filter((scenario) => scenarioIds.has(scenario.id))
          : project.scenarios;

      for (const scenario of scenariosToRun) {
        const payload = { inputs: scenario.inputs };
        if (scenario.id === activeScenarioId || project.scenarios.length === 1) {
          const sizingResponse = await postJSON<SizingResponse>('/compute/sizing', payload);
          setSizing(sizingResponse);
        }
        const simResponse = await postJSON<SimulationResponse>('/simulate', payload);
        simResults[scenario.id] = simResponse;
      }
      setSimulations((prev) => ({ ...prev, ...simResults }));
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unexpected error running simulation.');
      }
    } finally {
      setIsRunning(false);
    }
  };

  const simSeries = activeSimulation?.outputs.series;
  const pressurantLimitPa = activeScenario
    ? toPressurePa(activeScenario.inputs.pressurant.lower_limit)
    : null;
  const gasSelection =
    activeScenario && gasOptions.includes(activeScenario.inputs.pressurant.gas)
      ? activeScenario.inputs.pressurant.gas
      : CUSTOM_OPTION;
  const copvMaterialSelection =
    activeScenario && activeScenario.inputs.pressurant.copv_material
      ? materialOptions.includes(activeScenario.inputs.pressurant.copv_material)
        ? activeScenario.inputs.pressurant.copv_material
        : CUSTOM_OPTION
      : CUSTOM_OPTION;
  const pressurantCrossIndex =
    simSeries && pressurantLimitPa
      ? simSeries.copv_pressure_pa.findIndex((value) => value <= pressurantLimitPa)
      : -1;
  const pressurantCrossTime =
    pressurantCrossIndex >= 0 && simSeries
      ? simSeries.time_s[pressurantCrossIndex]
      : null;

  const healthChecks = useMemo(() => {
    if (!activeScenario || !simSeries) {
      return [
        { label: 'Prop Reserve', value: '—', status: 'neutral' },
        { label: 'Pressurant', value: '—', status: 'neutral' },
        { label: 'Max Accel', value: '—', status: 'neutral' },
        { label: 'Max Vel', value: '—', status: 'neutral' }
      ];
    }

    const fuelMin = minValue(simSeries.fuel_kg);
    const oxMin = minValue(simSeries.ox_kg);
    const fuelInitial = toMassKg(activeScenario.inputs.propellants.fuel_mass);
    const oxInitial = toMassKg(activeScenario.inputs.propellants.ox_mass);
    const reservePct = Math.min(
      fuelInitial > 0 ? (fuelMin / fuelInitial) * 100 : 0,
      oxInitial > 0 ? (oxMin / oxInitial) * 100 : 0
    );

    const minPressurant = minValue(simSeries.copv_pressure_pa) / 1e6;
    const maxAccel = maxAbs(simSeries.acceleration_m_s2);
    const maxVel = maxAbs(simSeries.velocity_m_s);

    return [
      {
        label: 'Prop Reserve',
        value: `${formatNumber(reservePct, 1)}%`,
        status: reservePct > 10 ? 'ok' : 'warn'
      },
      {
        label: 'Pressurant',
        value: `${formatNumber(minPressurant, 1)} MPa`,
        status: pressurantLimitPa
          ? minPressurant * 1e6 > pressurantLimitPa
            ? 'ok'
            : 'warn'
          : 'neutral'
      },
      {
        label: 'Max Accel',
        value: `${formatNumber(maxAccel, 2)} m/s²`,
        status: 'ok'
      },
      {
        label: 'Max Vel',
        value: `${formatNumber(maxVel, 2)} m/s`,
        status: 'ok'
      }
    ];
  }, [activeScenario, simSeries, pressurantLimitPa]);

  const sizingOutputs = sizing?.outputs.tanks ?? [];
  const sizingWarnings = sizing?.outputs.warnings ?? [];
  const performance = sizing?.outputs.performance;
  const pressurantSummary = sizing?.outputs.pressurant;
  const regulatorSummary = sizing?.outputs.regulator;
  const massClosure = sizing?.outputs.mass_closure;
  const chimp = sizing?.outputs.chimp;


  return (
    <div className={railCollapsed ? 'app-shell rail-collapsed' : 'app-shell'}>
      <aside className={railCollapsed ? 'rail collapsed' : 'rail'}>
        <div className="rail-top">
          <div className="brand">
            <div className="brand-mark">LS</div>
            <div className="brand-text">
              <div className="brand-title">Lander Studio</div>
              <div className="brand-sub">Sizing + Flight Simulation</div>
            </div>
          </div>
          <button
            type="button"
            className="rail-toggle"
            onClick={() => setRailCollapsed((prev) => !prev)}
            aria-label={railCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {railCollapsed ? '>>' : '<<'}
          </button>
        </div>
        <div className="scenario-card">
          <div className="scenario-meta">Active Scenario</div>
          <div className="scenario-name">{activeScenario?.name ?? 'Loading…'}</div>
          <div className="scenario-detail">
            {activeScenario?.inputs.pressurant.gas ?? '—'} pressurant · Regulated · 1D
          </div>
        </div>
        <nav className="nav">
          {sections.map((label, index) => (
            <button
              key={label}
              className={index === active ? 'nav-item active' : 'nav-item'}
              onClick={() => setActive(index)}
              type="button"
              title={label}
            >
              <span className="nav-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="nav-label">{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <div className="eyebrow">Project</div>
            <h1>{activeSection}</h1>
            <p>{sectionSubtitle}</p>
          </div>
          <div className="topbar-actions">
            {backendStatus ? (
              <span className={`chip status ${backendStatus.ready ? 'ok' : 'warn'}`}>
                {backendStatus.ready ? 'Backend Online' : 'Backend Offline'}
              </span>
            ) : null}
            <button type="button" className="ghost" onClick={() => setCommandOpen(true)}>
              Cmd/Ctrl K
            </button>
            <button type="button" className="ghost" onClick={handleLoadProject}>
              Load Project
            </button>
            <button type="button" className="ghost" onClick={handleSaveProject}>
              Save Project
            </button>
            <button
              type="button"
              className="primary"
              onClick={runSimulation}
              disabled={isRunning || !activeScenario}
            >
              {isRunning ? 'Running…' : 'Run Simulation'}
            </button>
          </div>
        </header>

        {backendStatus && !backendStatus.ready ? (
          <div className="error-banner">
            <div>
              Backend offline. {backendStatus.error ?? 'Start the backend and retry.'}
            </div>
            {window.lander?.restartBackend ? (
              <button type="button" className="ghost small" onClick={retryBackend} disabled={backendChecking}>
                {backendChecking ? 'Retrying…' : 'Retry Backend'}
              </button>
            ) : null}
          </div>
        ) : null}
        {error ? <div className="error-banner">{error}</div> : null}

        <div className="section-tabs">
          {sections.map((label, index) => (
            <button
              key={label}
              type="button"
              className={index === active ? 'section-tab active' : 'section-tab'}
              onClick={() => setActive(index)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="status-row">
          {quickStats.map((stat) => (
            <div key={stat.label} className="stat-card">
              <div className="stat-label">{stat.label}</div>
              <div className="stat-value">{stat.value}</div>
            </div>
          ))}
        </div>

        {isDesign ? (
          <div className="design-layout">
            <div className="inputs-column">
              <div className="panel-stack">
          {isDesign ? (
            <section className="panel hero">
              <div className="panel-header">
                <h2>Scenario Inputs</h2>
                <div className="panel-actions">
                  {project ? (
                    <select
                      value={activeScenarioId ?? ''}
                      onChange={(event) => handleActiveScenarioChange(event.target.value)}
                    >
                      {project.scenarios.map((scenario) => (
                        <option key={scenario.id} value={scenario.id}>
                          {scenario.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <button
                    type="button"
                    className="chip"
                    onClick={duplicateScenario}
                    disabled={!activeScenario}
                  >
                    Duplicate Scenario
                  </button>
                </div>
              </div>
              <div className="panel-body">
                {activeScenario ? (
                  <div className="form-grid">
                    <div className="form-section required" data-section="mission">
                        <h3>Mission + Constraints</h3>
                        <UnitField
                          label="Target Altitude"
                          value={activeScenario.inputs.mission.target_altitude}
                          units="length"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, target_altitude: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Hover Case #1"
                          value={activeScenario.inputs.mission.hover_time}
                          units="time"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, hover_time: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Hover Case #2"
                          value={ensureUnitValue(activeScenario.inputs.mission.hover_time_case2, 's')}
                          units="time"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, hover_time_case2: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Total Time"
                          value={ensureUnitValue(activeScenario.inputs.mission.total_time, 's')}
                          units="time"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, total_time: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Touchdown Velocity"
                          value={ensureUnitValue(activeScenario.inputs.mission.touchdown_velocity, 'm/s')}
                          units="velocity"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, touchdown_velocity: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Target Final Altitude"
                          value={ensureUnitValue(activeScenario.inputs.mission.target_final_altitude, 'm')}
                          units="length"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, target_final_altitude: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Max Vel Up"
                          value={activeScenario.inputs.mission.constraints.max_vel_up}
                          units="velocity"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: {
                                ...inputs.mission,
                                constraints: { ...inputs.mission.constraints, max_vel_up: next }
                              }
                            }))
                          }
                        />
                        <UnitField
                          label="Max Vel Down"
                          value={activeScenario.inputs.mission.constraints.max_vel_down}
                          units="velocity"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: {
                                ...inputs.mission,
                                constraints: { ...inputs.mission.constraints, max_vel_down: next }
                              }
                            }))
                          }
                        />
                        <UnitField
                          label="Max Accel Up"
                          value={activeScenario.inputs.mission.constraints.max_accel_up}
                          units="accel"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: {
                                ...inputs.mission,
                                constraints: { ...inputs.mission.constraints, max_accel_up: next }
                              }
                            }))
                          }
                        />
                        <UnitField
                          label="Max Accel Down"
                          value={activeScenario.inputs.mission.constraints.max_accel_down}
                          units="accel"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: {
                                ...inputs.mission,
                                constraints: { ...inputs.mission.constraints, max_accel_down: next }
                              }
                            }))
                          }
                        />
                        <UnitField
                          label="Ambient Pressure (Patm)"
                          value={ensureUnitValue(activeScenario.inputs.mission.ambient_pressure, 'psia')}
                          units="pressure"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              mission: { ...inputs.mission, ambient_pressure: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="vehicle">
                        <h3>Vehicle</h3>
                        <UnitField
                          label="Dry Mass"
                          value={activeScenario.inputs.vehicle.dry_mass}
                          units="mass"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              vehicle: { ...inputs.vehicle, dry_mass: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Initial Wet Mass"
                          value={ensureUnitValue(activeScenario.inputs.vehicle.initial_wet_mass, 'kg')}
                          units="mass"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              vehicle: { ...inputs.vehicle, initial_wet_mass: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Wet Mass Limit"
                          value={ensureUnitValue(activeScenario.inputs.vehicle.wet_mass_limit, 'kg')}
                          units="mass"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              vehicle: { ...inputs.vehicle, wet_mass_limit: next }
                            }))
                          }
                        />
                        <NumberField
                          label="TWR Target (Initial)"
                          value={ensureNumber(activeScenario.inputs.vehicle.twr_initial_target)}
                          step={0.05}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              vehicle: { ...inputs.vehicle, twr_initial_target: next }
                            }))
                          }
                        />
                        <NumberField
                          label="TWR Target (Final)"
                          value={ensureNumber(activeScenario.inputs.vehicle.twr_final_target)}
                          step={0.05}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              vehicle: { ...inputs.vehicle, twr_final_target: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Mass Growth Fraction"
                          value={ensureNumber(activeScenario.inputs.vehicle.mass_growth_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              vehicle: { ...inputs.vehicle, mass_growth_fraction: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="propulsion">
                        <h3>Propulsion</h3>
                        <UnitField
                          label="Thrust Min"
                          value={activeScenario.inputs.propulsion.thrust_min}
                          units="force"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propulsion: { ...inputs.propulsion, thrust_min: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Thrust Max"
                          value={activeScenario.inputs.propulsion.thrust_max}
                          units="force"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propulsion: { ...inputs.propulsion, thrust_max: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Isp"
                          value={activeScenario.inputs.propulsion.isp}
                          units="time"
                          step={1}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propulsion: { ...inputs.propulsion, isp: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Mixture Ratio (O/F)"
                          value={activeScenario.inputs.propulsion.mixture_ratio}
                          step={0.1}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propulsion: { ...inputs.propulsion, mixture_ratio: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Min Mdot"
                          value={ensureUnitValue(activeScenario.inputs.propulsion.mdot_min, 'kg/s')}
                          units="mass_flow"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propulsion: { ...inputs.propulsion, mdot_min: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Max Mdot"
                          value={ensureUnitValue(activeScenario.inputs.propulsion.mdot_max, 'kg/s')}
                          units="mass_flow"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propulsion: { ...inputs.propulsion, mdot_max: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="propellants">
                        <h3>Propellants</h3>
                        <TextField
                          label="Fuel Name"
                          value={activeScenario.inputs.propellants.fuel_name ?? ''}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_name: next }
                            }))
                          }
                        />
                        <TextField
                          label="Ox Name"
                          value={activeScenario.inputs.propellants.ox_name ?? ''}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_name: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Fuel Mass"
                          value={activeScenario.inputs.propellants.fuel_mass}
                          units="mass"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_mass: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Ox Mass"
                          value={activeScenario.inputs.propellants.ox_mass}
                          units="mass"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_mass: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Fuel Density"
                          value={activeScenario.inputs.propellants.fuel_density}
                          units="density"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_density: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Ox Density"
                          value={activeScenario.inputs.propellants.ox_density}
                          units="density"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_density: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Fuel Ullage Fraction"
                          value={ensureNumber(activeScenario.inputs.propellants.fuel_ullage_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_ullage_fraction: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Ox Ullage Fraction"
                          value={ensureNumber(activeScenario.inputs.propellants.ox_ullage_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_ullage_fraction: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Fuel Temp"
                          value={ensureUnitValue(activeScenario.inputs.propellants.fuel_temperature, 'K')}
                          units="temperature"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_temperature: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Ox Temp"
                          value={ensureUnitValue(activeScenario.inputs.propellants.ox_temperature, 'K')}
                          units="temperature"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_temperature: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Fuel Reserve Fraction"
                          value={ensureNumber(activeScenario.inputs.propellants.fuel_reserve_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_reserve_fraction: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Ox Reserve Fraction"
                          value={ensureNumber(activeScenario.inputs.propellants.ox_reserve_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_reserve_fraction: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Fuel Unusable Fraction"
                          value={ensureNumber(activeScenario.inputs.propellants.fuel_unusable_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, fuel_unusable_fraction: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Ox Unusable Fraction"
                          value={ensureNumber(activeScenario.inputs.propellants.ox_unusable_fraction)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              propellants: { ...inputs.propellants, ox_unusable_fraction: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="pressurant">
                        <h3>Pressurant</h3>
                        <SelectField
                          label="Gas (Table)"
                          value={gasSelection}
                          options={[
                            ...gasOptions.map((name) => ({ label: name, value: name })),
                            { label: 'Custom', value: CUSTOM_OPTION }
                          ]}
                          onChange={handleGasSelection}
                        />
                        {gasSelection === CUSTOM_OPTION ? (
                          <TextField
                            label="Gas Name"
                            value={activeScenario.inputs.pressurant.gas}
                            onChange={(next) =>
                              updateScenarioInputs((inputs) => ({
                                ...inputs,
                                pressurant: { ...inputs.pressurant, gas: next }
                              }))
                            }
                          />
                        ) : null}
                        <SelectField
                          label="Scheme"
                          value={activeScenario.inputs.pressurant.scheme ?? 'regulated'}
                          options={[
                            { label: 'Regulated', value: 'regulated' },
                            { label: 'Blowdown', value: 'blowdown' }
                          ]}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, scheme: next as ScenarioInputs['pressurant']['scheme'] }
                            }))
                          }
                        />
                        <SelectField
                          label="Sizing Method"
                          value={activeScenario.inputs.pressurant.sizing_method ?? 'ideal-gas'}
                          options={[
                            { label: 'Ideal Gas (Isothermal)', value: 'ideal-gas' },
                            { label: 'Isentropic', value: 'isentropic' },
                            { label: 'Isenthalpic', value: 'isenthalpic' }
                          ]}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, sizing_method: next as ScenarioInputs['pressurant']['sizing_method'] }
                            }))
                          }
                        />
                        <UnitField
                          label="Init Pressure"
                          value={activeScenario.inputs.pressurant.initial_pressure}
                          units="pressure"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, initial_pressure: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Regulator Setpoint"
                          value={activeScenario.inputs.pressurant.regulator_setpoint}
                          units="pressure"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, regulator_setpoint: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Lower Limit"
                          value={activeScenario.inputs.pressurant.lower_limit}
                          units="pressure"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, lower_limit: next }
                            }))
                          }
                        />
                        <UnitField
                          label="COPV Volume"
                          value={activeScenario.inputs.pressurant.copv_volume}
                          units="volume"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_volume: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Init Temperature"
                          value={activeScenario.inputs.pressurant.initial_temperature}
                          units="temperature"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, initial_temperature: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Gas Constant"
                          value={activeScenario.inputs.pressurant.gas_constant}
                          units="gas_constant"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, gas_constant: next }
                            }))
                          }
                        />
                        <NumberField
                          label="Gas Gamma"
                          value={ensureNumber(activeScenario.inputs.pressurant.gas_gamma, 1.4)}
                          step={0.01}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, gas_gamma: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="copv">
                        <h3>COPV Structure</h3>
                        <SelectField
                          label="COPV Shape"
                          value={activeScenario.inputs.pressurant.copv_shape ?? 'sphere'}
                          options={[
                            { label: 'Sphere', value: 'sphere' },
                            { label: 'Cylinder', value: 'cylinder' }
                          ]}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_shape: next as ScenarioInputs['pressurant']['copv_shape'] }
                            }))
                          }
                        />
                        <SelectField
                          label="COPV Material (Table)"
                          value={copvMaterialSelection}
                          options={[
                            ...materialOptions.map((name) => ({ label: name, value: name })),
                            { label: 'Custom', value: CUSTOM_OPTION }
                          ]}
                          onChange={(next) => {
                            if (next === CUSTOM_OPTION) {
                              updateScenarioInputs((inputs) => ({
                                ...inputs,
                                pressurant: { ...inputs.pressurant, copv_material: inputs.pressurant.copv_material ?? '' }
                              }));
                              return;
                            }
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_material: next }
                            }));
                          }}
                        />
                        {copvMaterialSelection === CUSTOM_OPTION ? (
                          <TextField
                            label="COPV Material Name"
                            value={activeScenario.inputs.pressurant.copv_material ?? ''}
                            onChange={(next) =>
                              updateScenarioInputs((inputs) => ({
                                ...inputs,
                                pressurant: { ...inputs.pressurant, copv_material: next }
                              }))
                            }
                          />
                        ) : null}
                        <UnitField
                          label="COPV MEOP"
                          value={ensureUnitValue(activeScenario.inputs.pressurant.copv_meop, 'MPa')}
                          units="pressure"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_meop: next }
                            }))
                          }
                        />
                        <NumberField
                          label="COPV FoS"
                          value={ensureNumber(activeScenario.inputs.pressurant.copv_fos, 1.5)}
                          step={0.1}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_fos: next }
                            }))
                          }
                        />
                    <UnitField
                      label="COPV Inner Radius"
                      value={ensureUnitValue(activeScenario.inputs.pressurant.copv_inner_radius, 'm')}
                      units="length"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_inner_radius: next }
                            }))
                      }
                    />
                    <UnitField
                      label="COPV OD"
                      value={ensureUnitValue(activeScenario.inputs.pressurant.copv_outer_diameter, 'in')}
                      units="length"
                      onChange={(next) =>
                        updateScenarioInputs((inputs) => ({
                          ...inputs,
                          pressurant: { ...inputs.pressurant, copv_outer_diameter: next }
                        }))
                      }
                    />
                        <UnitField
                          label="COPV Length"
                          value={ensureUnitValue(activeScenario.inputs.pressurant.copv_cylinder_length, 'm')}
                          units="length"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_cylinder_length: next }
                            }))
                          }
                        />
                        <UnitField
                          label="COPV Min Thickness"
                          value={ensureUnitValue(activeScenario.inputs.pressurant.copv_min_thickness, 'm')}
                          units="length"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_min_thickness: next }
                            }))
                          }
                        />
                        <UnitField
                          label="COPV Corrosion Allow"
                          value={ensureUnitValue(activeScenario.inputs.pressurant.copv_corrosion_allowance, 'm')}
                          units="length"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              pressurant: { ...inputs.pressurant, copv_corrosion_allowance: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="regulator">
                        <h3>Regulator</h3>
                        <UnitField
                          label="Std Pressure"
                          value={activeScenario.inputs.regulator.standard_pressure}
                          units="pressure"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              regulator: { ...inputs.regulator, standard_pressure: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Std Temperature"
                          value={activeScenario.inputs.regulator.standard_temperature}
                          units="temperature"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              regulator: { ...inputs.regulator, standard_temperature: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Actual Temperature"
                          value={ensureUnitValue(activeScenario.inputs.regulator.actual_temperature, 'K')}
                          units="temperature"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              regulator: { ...inputs.regulator, actual_temperature: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Regulator Rating"
                          value={ensureUnitValue(activeScenario.inputs.regulator.rating_scfm, 'scfm')}
                          units="flow_rate"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              regulator: { ...inputs.regulator, rating_scfm: next }
                            }))
                          }
                        />
                    </div>
                    <div className="form-section required" data-section="simulation">
                        <h3>Simulation</h3>
                        <UnitField
                          label="Time Step"
                          value={activeScenario.inputs.simulation.dt}
                          units="time"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              simulation: { ...inputs.simulation, dt: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Max Time"
                          value={activeScenario.inputs.simulation.max_time}
                          units="time"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              simulation: { ...inputs.simulation, max_time: next }
                            }))
                          }
                        />
                        <UnitField
                          label="Gravity"
                          value={activeScenario.inputs.simulation.gravity}
                          units="accel"
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              simulation: { ...inputs.simulation, gravity: next }
                            }))
                          }
                        />
                        <SelectField
                          label="Sim Mode"
                          value={activeScenario.inputs.simulation.mode ?? 'auto'}
                          options={[
                            { label: 'Auto Guidance', value: 'auto' },
                            { label: 'Throttle Schedule', value: 'schedule' }
                          ]}
                          onChange={(next) =>
                            updateScenarioInputs((inputs) => ({
                              ...inputs,
                              simulation: { ...inputs.simulation, mode: next as 'auto' | 'schedule' }
                            }))
                          }
                        />
                    </div>
                  </div>
                ) : (
                  <div className="placeholder">Loading scenario data…</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel wide" data-section="tanks">
              <div className="panel-header">
                <h2>Tank Sizing</h2>
              </div>
              <div className="panel-body">
                {activeScenario ? (
                  <div className="tank-grid">
                    {activeScenario.inputs.tanks.map((tank, index) => {
                      const materialSelection = materialOptions.includes(tank.material) ? tank.material : CUSTOM_OPTION;
                      return (
                        <div key={tank.name + index} className="tank-card required">
                        <div className="tank-title">
                          <input
                            value={tank.name}
                            onChange={(event) =>
                              updateTank(index, (prev) => ({ ...prev, name: event.target.value }))
                            }
                          />
                          <select
                            value={tank.shape}
                            onChange={(event) =>
                              updateTank(index, (prev) => ({
                                ...prev,
                                shape: event.target.value as TankInput['shape']
                              }))
                            }
                          >
                            <option value="cylinder">Cylinder</option>
                            <option value="sphere">Sphere</option>
                          </select>
                        </div>
                        <div className="tank-fields">
                          <label>
                            <span>Material (Table)</span>
                            <select
                              value={materialSelection}
                              onChange={(event) => {
                                const next = event.target.value;
                                if (next === CUSTOM_OPTION) {
                                  updateTank(index, (prev) => ({
                                    ...prev,
                                    material: materialOptions.includes(prev.material) ? '' : prev.material
                                  }));
                                  return;
                                }
                                updateTank(index, (prev) => ({ ...prev, material: next }));
                              }}
                            >
                              {materialOptions.map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                              <option value={CUSTOM_OPTION}>Custom</option>
                            </select>
                          </label>
                          {materialSelection === CUSTOM_OPTION ? (
                            <label>
                              <span>Material Name</span>
                              <input
                                value={tank.material}
                                onChange={(event) =>
                                  updateTank(index, (prev) => ({ ...prev, material: event.target.value }))
                                }
                              />
                            </label>
                          ) : null}
                          <UnitField
                            label="MEOP"
                            value={tank.meop}
                            units="pressure"
                            onChange={(next) => updateTank(index, (prev) => ({ ...prev, meop: next }))}
                          />
                          <NumberField
                            label="Factor of Safety"
                            value={tank.fos}
                            step={0.1}
                            onChange={(next) => updateTank(index, (prev) => ({ ...prev, fos: next }))}
                          />
                        <UnitField
                          label="Inner Radius"
                          value={ensureUnitValue(tank.inner_radius, 'm')}
                          units="length"
                          onChange={(next) => updateTank(index, (prev) => ({ ...prev, inner_radius: next }))}
                        />
                        <UnitField
                          label="Inner Diameter"
                          value={ensureUnitValue(tank.inner_diameter, 'm')}
                          units="length"
                          onChange={(next) => updateTank(index, (prev) => ({ ...prev, inner_diameter: next }))}
                        />
                        <UnitField
                          label="Outer Diameter (OD)"
                          value={ensureUnitValue(tank.outer_diameter, 'in')}
                          units="length"
                          onChange={(next) => updateTank(index, (prev) => ({ ...prev, outer_diameter: next }))}
                        />
                        {tank.shape === 'cylinder' ? (
                          <UnitField
                            label="Cylinder Length"
                              value={ensureUnitValue(tank.cylinder_length, 'm')}
                              units="length"
                              onChange={(next) =>
                                updateTank(index, (prev) => ({ ...prev, cylinder_length: next }))
                              }
                            />
                          ) : null}
                          <UnitField
                            label="Min Thickness"
                            value={ensureUnitValue(tank.min_thickness, 'm')}
                            units="length"
                            onChange={(next) => updateTank(index, (prev) => ({ ...prev, min_thickness: next }))}
                          />
                          <UnitField
                            label="Corrosion Allowance"
                            value={ensureUnitValue(tank.corrosion_allowance, 'm')}
                            units="length"
                            onChange={(next) =>
                              updateTank(index, (prev) => ({ ...prev, corrosion_allowance: next }))
                            }
                          />
                          <NumberField
                            label="Ullage Fraction"
                            value={tank.ullage ?? 0}
                            step={0.01}
                            onChange={(next) => updateTank(index, (prev) => ({ ...prev, ullage: next }))}
                          />
                        </div>
                      </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="placeholder">Loading tanks…</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel wide" data-section="throttle">
              <div className="panel-header">
                <h2>Throttle Schedule</h2>
                {activeScenario?.inputs.simulation.mode === 'schedule' ? (
                  <button type="button" className="chip" onClick={addSegment}>
                    Add Segment
                  </button>
                ) : null}
              </div>
              <div className="panel-body">
                {!activeScenario ? (
                  <div className="placeholder">Loading segments…</div>
                ) : activeScenario.inputs.simulation.mode === 'schedule' ? (
                  <div className="segment-list">
                    {activeScenario.inputs.simulation.segments.map((segment, index) => (
                      <div key={`${segment.label ?? 'segment'}-${index}`} className="segment-row">
                        <input
                          className="segment-label"
                          value={segment.label ?? `Segment ${index + 1}`}
                          onChange={(event) =>
                            updateSegment(index, (prev) => ({ ...prev, label: event.target.value }))
                          }
                        />
                        <UnitField
                          label="Duration"
                          value={segment.duration}
                          units="time"
                          onChange={(next) => updateSegment(index, (prev) => ({ ...prev, duration: next }))}
                        />
                        <NumberField
                          label="Throttle"
                          value={segment.throttle}
                          step={0.05}
                          onChange={(next) =>
                            updateSegment(index, (prev) => ({ ...prev, throttle: Math.min(1, Math.max(0, next)) }))
                          }
                        />
                        <button type="button" className="ghost small" onClick={() => removeSegment(index)}>
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="placeholder">
                    Auto guidance is enabled. Throttle schedule is ignored and generated from mission constraints.
                  </div>
                )}
              </div>
            </section>
          ) : null}

              </div>
            </div>
            <div className="outputs-column">
              <section className="panel outputs-shell">
                <div className="panel-header">
                  <h2>Outputs</h2>
                </div>
                <div className="panel-body">
                  <div className="outputs-grid">

          {isDesign ? (
            <section className="panel">
              <div className="panel-header">
                <h2>Constraint Health</h2>
              </div>
              <div className="panel-body">
                <div className="health-list">
                  {healthChecks.map((check) => (
                    <div key={check.label} className={`health-item ${check.status}`}>
                      <span>{check.label}</span>
                      <strong>{check.value}</strong>
                    </div>
                  ))}
                </div>
                <div className="alert-box">
                  {!simSeries
                    ? 'Run simulation to compute pressurant margins.'
                    : pressurantCrossTime
                      ? `Pressurant drops below lower limit at ~${formatNumber(pressurantCrossTime, 1)} s. Increase COPV volume or lower setpoint.`
                      : 'No pressurant violations detected in the current run.'}
                </div>
                {activeSimulation?.outputs.events.violations.length ? (
                  <div className="warning-list">
                    {activeSimulation.outputs.events.violations.map((warning) => (
                      <div key={warning}>{warning}</div>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel">
              <div className="panel-header">
                <h2>Chimp Lander Parity</h2>
                <div className="panel-actions">
                  <button
                    type="button"
                    className="chip"
                    onClick={applySizingToScenario}
                    disabled={!chimp || !activeScenario}
                  >
                    Apply to Scenario
                  </button>
                </div>
              </div>
              <div className="panel-body">
                {chimp ? (
                  <div className="table">
                    <div className="row">
                      <span>Duration</span>
                      <strong>{formatNumber(chimp.flight.duration_s, 4)} s</strong>
                    </div>
                    <div className="row">
                      <span>Wet / Dry Mass</span>
                      <strong>
                        {formatNumber(chimp.flight.wet_mass_kg, 4)} / {formatNumber(chimp.flight.dry_mass_kg, 4)} kg
                      </strong>
                    </div>
                    <div className="row">
                      <span>Propellant Mass</span>
                      <strong>{formatNumber(chimp.flight.propellant_mass_kg, 4)} kg</strong>
                    </div>
                    <div className="row">
                      <span>Fuel / Ox Mass</span>
                      <strong>
                        {formatNumber(chimp.flight.fuel_mass_kg, 4)} / {formatNumber(chimp.flight.ox_mass_kg, 4)} kg
                      </strong>
                    </div>
                    <div className="row">
                      <span>Max Accel Up / Down</span>
                      <strong>
                        {formatNumber(chimp.flight.max_accel_up_m_s2, 4)} / {formatNumber(chimp.flight.max_accel_down_m_s2, 4)} m/s²
                      </strong>
                    </div>
                    <div className="row">
                      <span>Case #1 / #2 Time</span>
                      <strong>
                        {formatNumber(chimp.flight.flight_case_1_time_s, 4)} / {formatNumber(chimp.flight.flight_case_2_time_s, 4)} s
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="row muted">Run sizing to populate parity outputs.</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel">
              <div className="panel-header">
                <h2>Performance Summary</h2>
              </div>
              <div className="panel-body">
                {performance ? (
                  <div className="table">
                    <div className="row">
                      <span>Ideal Δv</span>
                      <strong>{formatUnit(performance.delta_v_ideal, 1)}</strong>
                    </div>
                    <div className="row">
                      <span>Total Impulse</span>
                      <strong>{formatUnit(performance.total_impulse, 0)}</strong>
                    </div>
                    <div className="row">
                      <span>mdot Range</span>
                      <strong>
                        {formatUnit(performance.mdot_min, 2)} → {formatUnit(performance.mdot_max, 2)}
                      </strong>
                    </div>
                    <div className="row">
                      <span>TWR (start / end)</span>
                      <strong>
                        {formatNumber(performance.twr_initial, 2)} / {formatNumber(performance.twr_final, 2)}
                      </strong>
                    </div>
                    <div className="row">
                      <span>Propellant Fraction</span>
                      <strong>{formatNumber(performance.propellant_mass_fraction * 100, 1)}%</strong>
                    </div>
                  </div>
                ) : (
                  <div className="row muted">Run sizing to populate performance data.</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel">
              <div className="panel-header">
                <h2>Pressurant Summary</h2>
              </div>
              <div className="panel-body">
                {pressurantSummary ? (
                  <div className="table">
                    <div className="row">
                      <span>COPV Gas Mass</span>
                      <strong>{formatUnit(pressurantSummary.copv_mass_initial, 3)}</strong>
                    </div>
                    <div className="row">
                      <span>Required Gas Mass</span>
                      <strong>{formatUnit(pressurantSummary.pressurant_mass_required, 3)}</strong>
                    </div>
                    <div className="row">
                      <span>Pressurant Margin</span>
                      <strong>{formatNumber(pressurantSummary.pressurant_margin * 100, 1)}%</strong>
                    </div>
                    <div className="row">
                      <span>Required COPV Vol</span>
                      <strong>{formatUnit(pressurantSummary.copv_volume_required, 4)}</strong>
                    </div>
                    <div className="row">
                      <span>COPV Volume Margin</span>
                      <strong>{formatNumber(pressurantSummary.copv_volume_margin * 100, 1)}%</strong>
                    </div>
                    {pressurantSummary.copv_thickness ? (
                      <div className="row">
                        <span>COPV Thickness</span>
                        <strong>{formatUnit(pressurantSummary.copv_thickness, 4)}</strong>
                      </div>
                    ) : null}
                    {pressurantSummary.copv_mass_estimate ? (
                      <div className="row">
                        <span>COPV Mass</span>
                        <strong>{formatUnit(pressurantSummary.copv_mass_estimate, 2)}</strong>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="row muted">Run sizing to populate pressurant summary.</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel">
              <div className="panel-header">
                <h2>Regulator Flow</h2>
              </div>
              <div className="panel-body">
                {regulatorSummary ? (
                  <div className="table">
                    <div className="row">
                      <span>SCFM Total</span>
                      <strong>{formatUnit(regulatorSummary.scfm_total, 2)}</strong>
                    </div>
                    <div className="row">
                      <span>SCFM Fuel / Ox</span>
                      <strong>
                        {formatUnit(regulatorSummary.scfm_fuel, 2)} / {formatUnit(regulatorSummary.scfm_ox, 2)}
                      </strong>
                    </div>
                    <div className="row">
                      <span>ACFM Total</span>
                      <strong>{formatUnit(regulatorSummary.acfm_total, 2)}</strong>
                    </div>
                    {regulatorSummary.rating_scfm ? (
                      <div className="row">
                        <span>Rating</span>
                        <strong>
                          {formatUnit(regulatorSummary.rating_scfm, 1)}{' '}
                          {regulatorSummary.rating_pass === false ? '(WARN)' : '(OK)'}
                        </strong>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="row muted">Run sizing to populate regulator flow.</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel">
              <div className="panel-header">
                <h2>Mass Closure</h2>
              </div>
              <div className="panel-body">
                {massClosure ? (
                  <div className="table">
                    <div className="row">
                      <span>Dry Mass Base</span>
                      <strong>{formatUnit(massClosure.dry_mass_base, 1)}</strong>
                    </div>
                    <div className="row">
                      <span>Tank Mass Total</span>
                      <strong>{formatUnit(massClosure.tank_mass_total, 2)}</strong>
                    </div>
                    <div className="row">
                      <span>Pressurant System</span>
                      <strong>{formatUnit(massClosure.pressurant_system_mass, 2)}</strong>
                    </div>
                    <div className="row">
                      <span>Wet Mass</span>
                      <strong>{formatUnit(massClosure.wet_mass, 2)}</strong>
                    </div>
                    {massClosure.wet_mass_margin ? (
                      <div className="row">
                        <span>Wet Mass Margin</span>
                        <strong>{formatUnit(massClosure.wet_mass_margin, 2)}</strong>
                      </div>
                    ) : null}
                    <div className="row">
                      <span>TWR (init / final)</span>
                      <strong>
                        {formatNumber(massClosure.twr_initial, 2)} / {formatNumber(massClosure.twr_final, 2)}
                      </strong>
                    </div>
                    {massClosure.twr_target_pass !== null && massClosure.twr_target_pass !== undefined ? (
                      <div className="row">
                        <span>TWR Target Pass</span>
                        <strong>{massClosure.twr_target_pass ? 'Yes' : 'No'}</strong>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="row muted">Run sizing to populate mass closure.</div>
                )}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel compact">
              <div className="panel-header">
                <h2>Tank Outputs</h2>
              </div>
              <div className="panel-body">
                <div className="table">
                  {sizingOutputs.length > 0 ? (
                    sizingOutputs.slice(0, 3).map((tank) => (
                      <div key={tank.name} className="row">
                        <span>{tank.name}</span>
                        <strong>
                          {formatUnit(tank.thickness, 4)} | ID {formatUnit(tank.inner_diameter, 2)} | MoS {formatNumber(tank.margin_of_safety, 2)}
                        </strong>
                      </div>
                    ))
                  ) : (
                    <div className="row muted">Run sizing to populate outputs.</div>
                  )}
                </div>
                {sizingWarnings.length > 0 ? (
                  <div className="warning-list">
                    {sizingWarnings.map((warning) => (
                      <div key={warning}>{warning}</div>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {isDesign ? (
            <section className="panel wide">
              <div className="panel-header">
                <h2>Simulation Playback</h2>
              </div>
              <div className="panel-body">
                <PlaybackPanel
                  activeScenario={activeScenario}
                  activeSimulation={activeSimulation}
                  scenarios={project?.scenarios ?? []}
                  overlayIds={overlayIds}
                  overlayData={overlayData}
                  toggleOverlay={toggleOverlay}
                  palette={OVERLAY_PALETTE}
                />
              </div>
            </section>
          ) : null}

                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : (
          <div className="grid">
          {isTables ? (
            <section className="panel wide">
              <div className="panel-header">
                <h2>Materials & Gas Tables</h2>
                <button
                  type="button"
                  className="chip"
                  onClick={saveTables}
                  disabled={tablesSaving || tablesLoading}
                >
                  {tablesSaving ? 'Saving…' : 'Save Tables'}
                </button>
              </div>
              <div className="panel-body">
                {tablesError ? <div className="warning-list">{tablesError}</div> : null}
                {tablesLoading ? (
                  <div className="placeholder">Loading tables…</div>
                ) : (
                  <div className="tables-grid">
                    <div className="table-editor">
                      <div className="table-editor-header">
                        <h3>Materials</h3>
                        <button type="button" className="ghost small" onClick={addMaterialRow}>
                          Add Row
                        </button>
                      </div>
                    <div className="table-editor-grid table-header gas-grid">
                      <span>Name</span>
                      <span>Density (kg/m³)</span>
                      <span>Yield (psi)</span>
                      <span>Ultimate (psi)</span>
                      <span></span>
                    </div>
                    {materialsTable?.rows.map((row, index) => (
                      <div key={`${row.name}-${index}`} className="table-editor-grid">
                          <input
                            value={row.name}
                            onChange={(event) => updateMaterialRow(index, (prev) => ({ ...prev, name: event.target.value }))}
                          />
                          <input
                            type="number"
                            value={row.density_kg_m3}
                            onChange={(event) =>
                              updateMaterialRow(index, (prev) => ({
                                ...prev,
                                density_kg_m3: Number(event.target.value)
                              }))
                            }
                          />
                        <input
                          type="number"
                          value={row.yield_strength_psi}
                          onChange={(event) =>
                            updateMaterialRow(index, (prev) => ({
                              ...prev,
                              yield_strength_psi: Number(event.target.value)
                            }))
                          }
                        />
                        <input
                          type="number"
                          value={row.ultimate_strength_psi ?? 0}
                          onChange={(event) =>
                            updateMaterialRow(index, (prev) => ({
                              ...prev,
                              ultimate_strength_psi: Number(event.target.value)
                            }))
                          }
                        />
                          <button type="button" className="ghost small" onClick={() => removeMaterialRow(index)}>
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="table-editor">
                      <div className="table-editor-header">
                        <h3>Gases</h3>
                        <button type="button" className="ghost small" onClick={addGasRow}>
                          Add Row
                        </button>
                      </div>
                    <div className="table-editor-grid table-header gas-grid">
                      <span>Name</span>
                      <span>R (J/kg-K)</span>
                      <span>Gamma</span>
                      <span>JT (R/psi)</span>
                      <span></span>
                    </div>
                    {gasesTable?.rows.map((row, index) => (
                      <div key={`${row.name}-${index}`} className="table-editor-grid gas-grid">
                          <input
                            value={row.name}
                            onChange={(event) => updateGasRow(index, (prev) => ({ ...prev, name: event.target.value }))}
                          />
                          <input
                            type="number"
                            value={row.gas_constant_j_kg_k}
                            onChange={(event) =>
                              updateGasRow(index, (prev) => ({
                                ...prev,
                                gas_constant_j_kg_k: Number(event.target.value)
                              }))
                            }
                          />
                        <input
                          type="number"
                          value={row.gamma}
                          onChange={(event) =>
                            updateGasRow(index, (prev) => ({ ...prev, gamma: Number(event.target.value) }))
                          }
                        />
                        <input
                          type="number"
                          value={row.jt_r_per_psi}
                          onChange={(event) =>
                            updateGasRow(index, (prev) => ({ ...prev, jt_r_per_psi: Number(event.target.value) }))
                          }
                        />
                        <button type="button" className="ghost small" onClick={() => removeGasRow(index)}>
                          Remove
                        </button>
                      </div>
                    ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          ) : null}

          {isExport ? (
            <section className="panel wide">
              <div className="panel-header">
                <h2>Export</h2>
              </div>
              <div className="panel-body">
                <div className="placeholder">
                  Export is intentionally disabled for now. Focus on sizing and simulation validation first.
                </div>
              </div>
            </section>
          ) : null}
          </div>
        )}

        {commandOpen ? (
          <div className="command-overlay" onClick={() => setCommandOpen(false)}>
            <div className="command-panel" onClick={(event) => event.stopPropagation()}>
              <input
                ref={commandInputRef}
                placeholder="Type a command or section…"
                value={commandQuery}
                onChange={(event) => setCommandQuery(event.target.value)}
              />
              <div className="command-list">
                {commandItems.length === 0 ? (
                  <div className="command-empty">No matches</div>
                ) : (
                  commandItems.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className={index === commandIndex ? 'command-item active' : 'command-item'}
                      onMouseEnter={() => setCommandIndex(index)}
                      onClick={() => {
                        item.action();
                        setCommandOpen(false);
                        setCommandQuery('');
                      }}
                    >
                      {item.label}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
