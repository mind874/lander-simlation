import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { Scenario, SimulationResponse, UnitValue } from './types';

type SimSeries = SimulationResponse['outputs']['series'];
type OverlayDatum = { scenario: Scenario; index: number; sim: SimSeries };

type FrameState = {
  t: number;
  altitude_m: number;
  velocity_m_s: number;
  acceleration_m_s2: number;
  thrust_n: number;
  throttle: number;
  mass_kg: number;
  fuel_kg: number;
  ox_kg: number;
  copv_pressure_pa: number;
  pressurant_mass_kg: number;
  twr: number;
  mass_flow_kg_s: number;
  index: number;
};

type PlaybackMode = 'cursor' | 'reveal';

const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const toMassKg = (value: UnitValue) => {
  if (value.unit === 'kg') return value.value;
  if (value.unit === 'lb') return value.value * 0.45359237;
  return value.value;
};

const toPressurePa = (value: UnitValue) => {
  if (value.unit === 'Pa') return value.value;
  if (value.unit === 'kPa') return value.value * 1e3;
  if (value.unit === 'MPa') return value.value * 1e6;
  if (value.unit === 'bar') return value.value * 1e5;
  if (value.unit === 'psi' || value.unit === 'psia') return value.value * 6894.757;
  return value.value;
};

const toAccelMps2 = (value: UnitValue) => {
  if (value.unit === 'm/s^2') return value.value;
  if (value.unit === 'ft/s^2') return value.value * 0.3048;
  return value.value;
};

const formatNumber = (value: number, decimals = 2) =>
  Number.isFinite(value) ? value.toFixed(decimals) : '—';

const interpolateAt = (series: SimSeries, t: number): FrameState => {
  const time = series.time_s;
  const n = time.length;
  if (n === 0) {
    return {
      t: 0,
      altitude_m: 0,
      velocity_m_s: 0,
      acceleration_m_s2: 0,
      thrust_n: 0,
      throttle: 0,
      mass_kg: 0,
      fuel_kg: 0,
      ox_kg: 0,
      copv_pressure_pa: 0,
      pressurant_mass_kg: 0,
      twr: 0,
      mass_flow_kg_s: 0,
      index: 0
    };
  }

  if (t <= time[0]) {
    return {
      t: time[0],
      altitude_m: series.altitude_m[0],
      velocity_m_s: series.velocity_m_s[0],
      acceleration_m_s2: series.acceleration_m_s2[0],
      thrust_n: series.thrust_n[0],
      throttle: series.throttle[0],
      mass_kg: series.mass_kg[0],
      fuel_kg: series.fuel_kg[0],
      ox_kg: series.ox_kg[0],
      copv_pressure_pa: series.copv_pressure_pa[0],
      pressurant_mass_kg: series.pressurant_mass_kg[0],
      twr: series.twr[0],
      mass_flow_kg_s: series.mass_flow_kg_s[0],
      index: 0
    };
  }

  if (t >= time[n - 1]) {
    return {
      t: time[n - 1],
      altitude_m: series.altitude_m[n - 1],
      velocity_m_s: series.velocity_m_s[n - 1],
      acceleration_m_s2: series.acceleration_m_s2[n - 1],
      thrust_n: series.thrust_n[n - 1],
      throttle: series.throttle[n - 1],
      mass_kg: series.mass_kg[n - 1],
      fuel_kg: series.fuel_kg[n - 1],
      ox_kg: series.ox_kg[n - 1],
      copv_pressure_pa: series.copv_pressure_pa[n - 1],
      pressurant_mass_kg: series.pressurant_mass_kg[n - 1],
      twr: series.twr[n - 1],
      mass_flow_kg_s: series.mass_flow_kg_s[n - 1],
      index: n - 1
    };
  }

  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (time[mid] <= t) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const i = clamp(hi, 0, n - 2);
  const t0 = time[i];
  const t1 = time[i + 1];
  const denom = t1 - t0;
  const alpha = denom > 0 ? (t - t0) / denom : 0;
  const lerp = (arr: number[]) => arr[i] * (1 - alpha) + arr[i + 1] * alpha;

  return {
    t,
    altitude_m: lerp(series.altitude_m),
    velocity_m_s: lerp(series.velocity_m_s),
    acceleration_m_s2: lerp(series.acceleration_m_s2),
    thrust_n: lerp(series.thrust_n),
    throttle: lerp(series.throttle),
    mass_kg: lerp(series.mass_kg),
    fuel_kg: lerp(series.fuel_kg),
    ox_kg: lerp(series.ox_kg),
    copv_pressure_pa: lerp(series.copv_pressure_pa),
    pressurant_mass_kg: lerp(series.pressurant_mass_kg),
    twr: lerp(series.twr),
    mass_flow_kg_s: lerp(series.mass_flow_kg_s),
    index: i
  };
};

const buildFlightSeries = (data: OverlayDatum[], palette: string[]) =>
  data.flatMap(({ scenario, index, sim }) => {
    const color = palette[index % palette.length];
    return [
      {
        name: `${scenario.name} Altitude`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.altitude_m[i]]),
        yAxisIndex: 0,
        lineStyle: { color, width: 2 }
      },
      {
        name: `${scenario.name} Velocity`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.velocity_m_s[i]]),
        yAxisIndex: 1,
        lineStyle: { color, width: 1.6, type: 'dashed' }
      },
      {
        name: `${scenario.name} Accel`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.acceleration_m_s2[i]]),
        yAxisIndex: 2,
        lineStyle: { color, width: 1.4, type: 'dotted' }
      }
    ];
  });

const buildThrustSeries = (data: OverlayDatum[], palette: string[]) =>
  data.flatMap(({ scenario, index, sim }) => {
    const color = palette[index % palette.length];
    const gravity = toAccelMps2(scenario.inputs.simulation.gravity);
    return [
      {
        name: `${scenario.name} Thrust`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.thrust_n[i]]),
        yAxisIndex: 0,
        lineStyle: { color, width: 2 }
      },
      {
        name: `${scenario.name} Throttle`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.throttle[i]]),
        yAxisIndex: 1,
        lineStyle: { color, width: 1.6, type: 'dashed' }
      },
      {
        name: `${scenario.name} TWR`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.twr[i]]),
        yAxisIndex: 1,
        lineStyle: { color, width: 1.4 }
      },
      {
        name: `${scenario.name} Net g`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, gravity > 0 ? sim.acceleration_m_s2[i] / gravity : 0]),
        yAxisIndex: 1,
        lineStyle: { color, width: 1.2, type: 'dotted' }
      }
    ];
  });

const buildPropSeries = (data: OverlayDatum[], palette: string[]) =>
  data.flatMap(({ scenario, index, sim }) => {
    const color = palette[index % palette.length];
    return [
      {
        name: `${scenario.name} Fuel`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.fuel_kg[i]]),
        yAxisIndex: 0,
        lineStyle: { color, width: 2 }
      },
      {
        name: `${scenario.name} Ox`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.ox_kg[i]]),
        yAxisIndex: 0,
        lineStyle: { color, width: 1.6, type: 'dashed' }
      },
      {
        name: `${scenario.name} Total Mass`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.mass_kg[i]]),
        yAxisIndex: 0,
        lineStyle: { color, width: 1.4, opacity: 0.6 }
      },
      {
        name: `${scenario.name} Pressurant`,
        type: 'line',
        smooth: true,
        data: sim.time_s.map((t, i) => [t, sim.copv_pressure_pa[i] / 1e6]),
        yAxisIndex: 1,
        lineStyle: { color, width: 1.2, type: 'dotted' }
      }
    ];
  });

type PlaybackPanelProps = {
  activeScenario: Scenario | null;
  activeSimulation: SimulationResponse | null;
  scenarios: Scenario[];
  overlayIds: string[];
  overlayData: OverlayDatum[];
  toggleOverlay: (id: string) => void;
  palette: string[];
};

export default function PlaybackPanel({
  activeScenario,
  activeSimulation,
  scenarios,
  overlayIds,
  overlayData,
  toggleOverlay,
  palette
}: PlaybackPanelProps) {
  const series = activeSimulation?.outputs.series ?? null;
  const tEnd = series?.time_s.at(-1) ?? 0;
  const hasSeries = Boolean(series && series.time_s.length);

  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [mode, setMode] = useState<PlaybackMode>('cursor');
  const [displayTime, setDisplayTime] = useState(0);
  const [frameDisplay, setFrameDisplay] = useState<FrameState | null>(null);

  const tPlayRef = useRef(0);
  const lastTickRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastUiUpdateRef = useRef(0);

  const flightChartRef = useRef<ReactECharts>(null);
  const thrustChartRef = useRef<ReactECharts>(null);
  const propChartRef = useRef<ReactECharts>(null);

  const sandboxRef = useRef<HTMLCanvasElement>(null);
  const sandboxMetricsRef = useRef({ width: 0, height: 0, dpr: 1, maxAlt: 1, pxPerM: 1, groundY: 0 });
  const revealIndexRef = useRef({ flight: -1, thrust: -1, prop: -1 });

  const effectiveOverlay = useMemo(() => {
    if (!series || !activeScenario) return overlayData;
    const hasActive = overlayData.some((item) => item.scenario.id === activeScenario.id);
    if (hasActive) return overlayData;
    return [
      { scenario: activeScenario, index: overlayData.length, sim: series },
      ...overlayData
    ];
  }, [overlayData, series, activeScenario]);

  const activeSeriesData = useMemo(() => {
    if (!series || !activeScenario) return null;
    return {
      flight: buildFlightSeries([{ scenario: activeScenario, index: 0, sim: series }], palette),
      thrust: buildThrustSeries([{ scenario: activeScenario, index: 0, sim: series }], palette),
      prop: buildPropSeries([{ scenario: activeScenario, index: 0, sim: series }], palette)
    };
  }, [series, activeScenario, palette]);

  const cursorFlightOption = useMemo(() => {
    if (!effectiveOverlay.length) return { xAxis: { type: 'value' }, yAxis: { type: 'value' }, series: [] };
    const seriesData = buildFlightSeries(effectiveOverlay, palette) as any[];
    if (seriesData[0]) {
      seriesData[0].markLine = {
        silent: true,
        symbol: 'none',
        lineStyle: { width: 1, opacity: 0.6 },
        data: [{ xAxis: 0 }]
      };
    }
    return {
      animation: false,
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      legend: {
        data: seriesData.map((entry: { name: string }) => entry.name),
        textStyle: { color: '#c8cbd2' },
        type: 'scroll'
      },
      grid: { left: 60, right: 50, top: 40, bottom: 32 },
      xAxis: {
        type: 'value',
        name: 'Time (s)',
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        axisLabel: { color: '#a6abb4' }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Altitude (m)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }
        },
        {
          type: 'value',
          name: 'Velocity (m/s)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        },
        {
          type: 'value',
          name: 'Accel (m/s²)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        }
      ],
      series: seriesData
    };
  }, [effectiveOverlay, palette]);

  const cursorThrustOption = useMemo(() => {
    if (!effectiveOverlay.length) return { xAxis: { type: 'value' }, yAxis: { type: 'value' }, series: [] };
    const seriesData = buildThrustSeries(effectiveOverlay, palette) as any[];
    if (seriesData[0]) {
      seriesData[0].markLine = {
        silent: true,
        symbol: 'none',
        lineStyle: { width: 1, opacity: 0.6 },
        data: [{ xAxis: 0 }]
      };
    }
    return {
      animation: false,
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      legend: {
        data: seriesData.map((entry: { name: string }) => entry.name),
        textStyle: { color: '#c8cbd2' },
        type: 'scroll'
      },
      grid: { left: 50, right: 50, top: 40, bottom: 32 },
      xAxis: {
        type: 'value',
        name: 'Time (s)',
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        axisLabel: { color: '#a6abb4' }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Thrust (N)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }
        },
        {
          type: 'value',
          name: 'Throttle / Ratios',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        }
      ],
      series: seriesData
    };
  }, [effectiveOverlay, palette]);

  const cursorPropOption = useMemo(() => {
    if (!effectiveOverlay.length) return { xAxis: { type: 'value' }, yAxis: { type: 'value' }, series: [] };
    const seriesData = buildPropSeries(effectiveOverlay, palette) as any[];
    if (seriesData[0]) {
      seriesData[0].markLine = {
        silent: true,
        symbol: 'none',
        lineStyle: { width: 1, opacity: 0.6 },
        data: [{ xAxis: 0 }]
      };
    }
    return {
      animation: false,
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      legend: {
        data: seriesData.map((entry: { name: string }) => entry.name),
        textStyle: { color: '#c8cbd2' },
        type: 'scroll'
      },
      grid: { left: 50, right: 60, top: 40, bottom: 32 },
      xAxis: {
        type: 'value',
        name: 'Time (s)',
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        axisLabel: { color: '#a6abb4' }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Mass (kg)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }
        },
        {
          type: 'value',
          name: 'Pressurant (MPa)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        }
      ],
      series: seriesData
    };
  }, [effectiveOverlay, palette]);

  const revealFlightOption = useMemo(() => {
    if (!activeSeriesData) return { xAxis: { type: 'value' }, yAxis: { type: 'value' }, series: [] };
    return {
      animation: false,
      backgroundColor: 'transparent',
      legend: { show: false },
      grid: { left: 60, right: 50, top: 40, bottom: 32 },
      xAxis: {
        type: 'value',
        name: 'Time (s)',
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        axisLabel: { color: '#a6abb4' }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Altitude (m)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }
        },
        {
          type: 'value',
          name: 'Velocity (m/s)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        },
        {
          type: 'value',
          name: 'Accel (m/s²)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        }
      ],
      series: activeSeriesData.flight.map((entry) => ({ ...entry, data: [] }))
    };
  }, [activeSeriesData]);

  const revealThrustOption = useMemo(() => {
    if (!activeSeriesData) return { xAxis: { type: 'value' }, yAxis: { type: 'value' }, series: [] };
    return {
      animation: false,
      backgroundColor: 'transparent',
      legend: { show: false },
      grid: { left: 50, right: 50, top: 40, bottom: 32 },
      xAxis: {
        type: 'value',
        name: 'Time (s)',
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        axisLabel: { color: '#a6abb4' }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Thrust (N)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }
        },
        {
          type: 'value',
          name: 'Throttle / Ratios',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        }
      ],
      series: activeSeriesData.thrust.map((entry) => ({ ...entry, data: [] }))
    };
  }, [activeSeriesData]);

  const revealPropOption = useMemo(() => {
    if (!activeSeriesData) return { xAxis: { type: 'value' }, yAxis: { type: 'value' }, series: [] };
    return {
      animation: false,
      backgroundColor: 'transparent',
      legend: { show: false },
      grid: { left: 50, right: 60, top: 40, bottom: 32 },
      xAxis: {
        type: 'value',
        name: 'Time (s)',
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        axisLabel: { color: '#a6abb4' }
      },
      yAxis: [
        {
          type: 'value',
          name: 'Mass (kg)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }
        },
        {
          type: 'value',
          name: 'Pressurant (MPa)',
          axisLine: { lineStyle: { color: 'rgba(255,255,255,0.2)' } },
          axisLabel: { color: '#a6abb4' },
          splitLine: { show: false }
        }
      ],
      series: activeSeriesData.prop.map((entry) => ({ ...entry, data: [] }))
    };
  }, [activeSeriesData]);

  const updateCursor = useCallback(
    (frame: FrameState) => {
      const gravity = activeScenario ? toAccelMps2(activeScenario.inputs.simulation.gravity) : 9.81;
      const netG = gravity > 0 ? frame.acceleration_m_s2 / gravity : 0;

      const update = (
        chartRef: React.RefObject<ReactECharts>,
        seriesPoints: Array<[number, number]>
      ) => {
        const instance = chartRef.current?.getEchartsInstance();
        if (!instance) return;
        instance.setOption(
          {
            series: seriesPoints.map((point) => ({
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { width: 1, opacity: 0.6 },
                data: [{ xAxis: frame.t }]
              },
              markPoint: {
                symbol: 'circle',
                symbolSize: 6,
                itemStyle: { opacity: 0.9 },
                data: [{ coord: point }]
              }
            }))
          },
          { lazyUpdate: true }
        );
      };

      update(flightChartRef, [
        [frame.t, frame.altitude_m],
        [frame.t, frame.velocity_m_s],
        [frame.t, frame.acceleration_m_s2]
      ]);
      update(thrustChartRef, [
        [frame.t, frame.thrust_n],
        [frame.t, frame.throttle],
        [frame.t, frame.twr],
        [frame.t, netG]
      ]);
      update(propChartRef, [
        [frame.t, frame.fuel_kg],
        [frame.t, frame.ox_kg],
        [frame.t, frame.mass_kg],
        [frame.t, frame.copv_pressure_pa / 1e6]
      ]);
    },
    [activeScenario]
  );

  const resetRevealCharts = useCallback(() => {
    revealIndexRef.current = { flight: -1, thrust: -1, prop: -1 };
    flightChartRef.current?.getEchartsInstance().setOption(revealFlightOption, true);
    thrustChartRef.current?.getEchartsInstance().setOption(revealThrustOption, true);
    propChartRef.current?.getEchartsInstance().setOption(revealPropOption, true);
  }, [revealFlightOption, revealPropOption, revealThrustOption]);

  const appendRevealData = useCallback(
    (frame: FrameState) => {
      if (!activeSeriesData || !series) return;
      const idx = frame.index;
      const last = revealIndexRef.current;
      if (idx <= last.flight) return;
      const range = (data: number[][], from: number, to: number) => data.slice(from + 1, to + 1);

      const flightInstance = flightChartRef.current?.getEchartsInstance();
      const thrustInstance = thrustChartRef.current?.getEchartsInstance();
      const propInstance = propChartRef.current?.getEchartsInstance();

      const flightData = activeSeriesData.flight.map((entry) => entry.data as number[][]);
      const thrustData = activeSeriesData.thrust.map((entry) => entry.data as number[][]);
      const propData = activeSeriesData.prop.map((entry) => entry.data as number[][]);

      flightData.forEach((data, seriesIndex) => {
        const chunk = range(data, last.flight, idx);
        if (chunk.length) {
          flightInstance?.appendData({ seriesIndex, data: chunk });
        }
      });
      thrustData.forEach((data, seriesIndex) => {
        const chunk = range(data, last.thrust, idx);
        if (chunk.length) {
          thrustInstance?.appendData({ seriesIndex, data: chunk });
        }
      });
      propData.forEach((data, seriesIndex) => {
        const chunk = range(data, last.prop, idx);
        if (chunk.length) {
          propInstance?.appendData({ seriesIndex, data: chunk });
        }
      });

      revealIndexRef.current = { flight: idx, thrust: idx, prop: idx };
    },
    [activeSeriesData, series]
  );

  const drawSandbox = useCallback(
    (frame: FrameState) => {
      const canvas = sandboxRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const metrics = sandboxMetricsRef.current;
      const width = metrics.width;
      const height = metrics.height;
      const dpr = metrics.dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const groundY = metrics.groundY;
      const pxPerM = metrics.pxPerM;

      ctx.fillStyle = 'rgba(6, 8, 10, 0.65)';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      const gridStep = Math.max(5, Math.round(metrics.maxAlt / 6));
      for (let alt = 0; alt <= metrics.maxAlt; alt += gridStep) {
        const y = groundY - alt * pxPerM;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(width, groundY);
      ctx.stroke();

      const x = width * 0.5;
      const bodyW = 36;
      const bodyH = 48;
      const y = groundY - frame.altitude_m * pxPerM - bodyH;

      ctx.fillStyle = '#e2e5ec';
      ctx.fillRect(x - bodyW / 2, y, bodyW, bodyH);

      ctx.strokeStyle = '#9aa2ad';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - bodyW / 2, y + bodyH);
      ctx.lineTo(x - bodyW / 2 - 12, y + bodyH + 16);
      ctx.moveTo(x + bodyW / 2, y + bodyH);
      ctx.lineTo(x + bodyW / 2 + 12, y + bodyH + 16);
      ctx.stroke();

      if (frame.throttle > 0.02 && frame.thrust_n > 0) {
        const flameLen = 20 + 40 * clamp(frame.throttle, 0, 1);
        ctx.fillStyle = 'rgba(255, 176, 72, 0.85)';
        ctx.beginPath();
        ctx.moveTo(x, y + bodyH + flameLen);
        ctx.lineTo(x - 10, y + bodyH);
        ctx.lineTo(x + 10, y + bodyH);
        ctx.closePath();
        ctx.fill();
      }
    },
    []
  );

  const updateFrame = useCallback(
    (frame: FrameState, now: number, forceUi = false) => {
      if (!frame) return;
      drawSandbox(frame);
      if (mode === 'cursor') {
        updateCursor(frame);
      } else {
        appendRevealData(frame);
      }

      if (forceUi || now - lastUiUpdateRef.current > 40) {
        setDisplayTime(frame.t);
        setFrameDisplay(frame);
        lastUiUpdateRef.current = now;
      }
    },
    [appendRevealData, drawSandbox, mode, updateCursor]
  );

  const handleSeek = useCallback(
    (nextTime: number) => {
      if (!series) return;
      const clamped = clamp(nextTime, 0, tEnd);
      tPlayRef.current = clamped;
      const frame = interpolateAt(series, clamped);

      if (mode === 'reveal' && frame.index < revealIndexRef.current.flight) {
        resetRevealCharts();
        if (frame.index > 0) {
          appendRevealData(frame);
        }
      } else if (mode === 'reveal') {
        appendRevealData(frame);
      } else {
        updateCursor(frame);
      }

      updateFrame(frame, performance.now(), true);
    },
    [appendRevealData, mode, resetRevealCharts, series, tEnd, updateCursor, updateFrame]
  );

  const togglePlay = () => {
    if (!hasSeries) return;
    setIsPlaying((prev) => !prev);
  };

  const resetPlayback = () => {
    setIsPlaying(false);
    handleSeek(0);
  };

  useEffect(() => {
    const canvas = sandboxRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      const maxAlt = series ? Math.max(...series.altitude_m, 1) : 1;
      const width = rect.width;
      const height = rect.height;
      const groundY = height * 0.82;
      const pxPerM = (height * 0.7) / maxAlt;
      sandboxMetricsRef.current = { width, height, dpr, maxAlt, pxPerM, groundY };
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [series]);

  useEffect(() => {
    if (!series) {
      setIsPlaying(false);
      setFrameDisplay(null);
      setDisplayTime(0);
      return;
    }
    tPlayRef.current = clamp(tPlayRef.current, 0, tEnd);
    const frame = interpolateAt(series, tPlayRef.current);
    if (mode === 'reveal') {
      resetRevealCharts();
    } else {
      updateCursor(frame);
    }
    updateFrame(frame, performance.now(), true);
  }, [series, tEnd, mode, resetRevealCharts, updateCursor, updateFrame]);

  useEffect(() => {
    if (!isPlaying || !series) return;

    const tick = (now: number) => {
      if (!lastTickRef.current) lastTickRef.current = now;
      const dt = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;

      const next = clamp(tPlayRef.current + dt * speed, 0, tEnd);
      tPlayRef.current = next;
      const frame = interpolateAt(series, next);
      updateFrame(frame, now);

      if (next >= tEnd) {
        setIsPlaying(false);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTickRef.current = null;
    };
  }, [isPlaying, series, speed, tEnd, updateFrame]);

  const fuelInitial = activeScenario ? toMassKg(activeScenario.inputs.propellants.fuel_mass) : 0;
  const oxInitial = activeScenario ? toMassKg(activeScenario.inputs.propellants.ox_mass) : 0;
  const pressInit = activeScenario ? toPressurePa(activeScenario.inputs.pressurant.initial_pressure) : 0;
  const gravity = activeScenario ? toAccelMps2(activeScenario.inputs.simulation.gravity) : 9.81;
  const fuelReserve = activeScenario
    ? fuelInitial *
      (Math.max(activeScenario.inputs.propellants.fuel_reserve_fraction ?? 0, 0) +
        Math.max(activeScenario.inputs.propellants.fuel_unusable_fraction ?? 0, 0))
    : 0;
  const oxReserve = activeScenario
    ? oxInitial *
      (Math.max(activeScenario.inputs.propellants.ox_reserve_fraction ?? 0, 0) +
        Math.max(activeScenario.inputs.propellants.ox_unusable_fraction ?? 0, 0))
    : 0;

  const fuelFrac = fuelInitial > 0 ? clamp((frameDisplay?.fuel_kg ?? fuelInitial) / fuelInitial, 0, 1) : 0;
  const oxFrac = oxInitial > 0 ? clamp((frameDisplay?.ox_kg ?? oxInitial) / oxInitial, 0, 1) : 0;
  const pressFrac = pressInit > 0
    ? clamp((frameDisplay?.copv_pressure_pa ?? pressInit) / pressInit, 0, 1)
    : 0;

  const fuelReserveFrac = fuelInitial > 0 ? clamp(fuelReserve / fuelInitial, 0, 1) : 0;
  const oxReserveFrac = oxInitial > 0 ? clamp(oxReserve / oxInitial, 0, 1) : 0;
  const pressLowerFrac = activeScenario
    ? clamp(
        toPressurePa(activeScenario.inputs.pressurant.lower_limit) / Math.max(pressInit, 1),
        0,
        1
      )
    : 0;
  const fuelLow = frameDisplay ? frameDisplay.fuel_kg <= fuelReserve : false;
  const oxLow = frameDisplay ? frameDisplay.ox_kg <= oxReserve : false;
  const pressLow = activeScenario
    ? (frameDisplay?.copv_pressure_pa ?? pressInit) <= toPressurePa(activeScenario.inputs.pressurant.lower_limit)
    : false;
  const netG = gravity > 0 ? (frameDisplay?.acceleration_m_s2 ?? 0) / gravity : 0;

  const gaugeAngle = -120 + 240 * pressFrac;
  const gaugeNeedle = {
    x: 60 + Math.cos((gaugeAngle * Math.PI) / 180) * 34,
    y: 60 + Math.sin((gaugeAngle * Math.PI) / 180) * 34
  };

  return (
    <div className="playback-panel">
      <div className="playback-toolbar">
        <div className="playback-group">
          <button type="button" className="ghost small" onClick={togglePlay} disabled={!hasSeries}>
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="ghost small" onClick={resetPlayback} disabled={!hasSeries}>
            Reset
          </button>
        </div>
        <div className="playback-group">
          <span>Speed</span>
          <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            {SPEEDS.map((option) => (
              <option key={option} value={option}>
                {option}×
              </option>
            ))}
          </select>
        </div>
        <div className="playback-group">
          <span>Mode</span>
          <button
            type="button"
            className={mode === 'cursor' ? 'chip active' : 'chip'}
            onClick={() => setMode('cursor')}
          >
            Cursor
          </button>
          <button
            type="button"
            className={mode === 'reveal' ? 'chip active' : 'chip'}
            onClick={() => setMode('reveal')}
          >
            Reveal
          </button>
        </div>
        <div className="playback-slider">
          <input
            type="range"
            min={0}
            max={tEnd}
            step={0.01}
            value={displayTime}
            onChange={(event) => handleSeek(Number(event.target.value))}
            disabled={!hasSeries}
          />
          <div className="playback-time">
            {formatNumber(displayTime, 2)} s / {formatNumber(tEnd, 2)} s
          </div>
        </div>
      </div>

      <div className="playback-layout">
        <div className="sandbox-card">
          <div className="sandbox-header">
            <h3>Sandbox</h3>
            <div className="sandbox-meta">
              Alt {formatNumber(frameDisplay?.altitude_m ?? 0, 1)} m · Vel {formatNumber(frameDisplay?.velocity_m_s ?? 0, 1)} m/s
            </div>
          </div>
          <canvas ref={sandboxRef} className="sandbox-canvas" />
        </div>
        <div className="systems-panel">
          <div className="systems-card">
            <h3>Propellant Tanks</h3>
            <div className="tank-row">
              <div className="tank-visual">
                <div className={`tank-shell ${fuelLow ? 'warn' : ''}`}>
                  <div className="tank-fill fuel" style={{ height: `${fuelFrac * 100}%` }} />
                  <div className="tank-marker" style={{ bottom: `${fuelReserveFrac * 100}%` }} />
                </div>
                <div className="tank-label">Fuel</div>
                <div className="tank-readout">{formatNumber(frameDisplay?.fuel_kg ?? fuelInitial, 2)} kg</div>
              </div>
              <div className="tank-visual">
                <div className={`tank-shell ${oxLow ? 'warn' : ''}`}>
                  <div className="tank-fill ox" style={{ height: `${oxFrac * 100}%` }} />
                  <div className="tank-marker" style={{ bottom: `${oxReserveFrac * 100}%` }} />
                </div>
                <div className="tank-label">Ox</div>
                <div className="tank-readout">{formatNumber(frameDisplay?.ox_kg ?? oxInitial, 2)} kg</div>
              </div>
            </div>
          </div>
          <div className="systems-card">
            <h3>Pressurant</h3>
            <div className={`gauge ${pressLow ? 'warn' : ''}`}>
              <svg width="120" height="120" viewBox="0 0 120 120">
                <circle cx="60" cy="60" r="44" stroke="rgba(255,255,255,0.15)" strokeWidth="8" fill="none" />
                <circle
                  cx="60"
                  cy="60"
                  r="44"
                  stroke={pressLow ? 'rgba(255,111,145,0.9)' : 'rgba(97,242,196,0.9)'}
                  strokeWidth="8"
                  fill="none"
                  strokeDasharray={`${276 * pressFrac} 276`}
                  strokeLinecap="round"
                  transform="rotate(-210 60 60)"
                />
                <line
                  x1="60"
                  y1="60"
                  x2={gaugeNeedle.x}
                  y2={gaugeNeedle.y}
                  stroke="rgba(255,176,72,0.9)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="60" cy="60" r="4" fill="rgba(255,176,72,0.9)" />
              </svg>
              <div className="gauge-readout">
                {formatNumber((frameDisplay?.copv_pressure_pa ?? pressInit) / 1e6, 2)} MPa
              </div>
              <div className="gauge-meta">
                Lower limit: {formatNumber((pressInit * pressLowerFrac) / 1e6, 2)} MPa
              </div>
            </div>
          </div>
          <div className="systems-card compact">
            <div className="system-kpi">
              <span>Throttle</span>
              <strong>{formatNumber((frameDisplay?.throttle ?? 0) * 100, 1)}%</strong>
            </div>
            <div className="system-kpi">
              <span>Thrust</span>
              <strong>{formatNumber((frameDisplay?.thrust_n ?? 0) / 1000, 2)} kN</strong>
            </div>
            <div className="system-kpi">
              <span>TWR</span>
              <strong>{formatNumber(frameDisplay?.twr ?? 0, 2)}</strong>
            </div>
            <div className="system-kpi">
              <span>Net g</span>
              <strong>{formatNumber(netG, 2)}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="overlay-controls">
        <span>Overlay</span>
        {scenarios.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            className={overlayIds.includes(scenario.id) ? 'chip active' : 'chip'}
            onClick={() => toggleOverlay(scenario.id)}
          >
            {scenario.name}
          </button>
        ))}
        {mode === 'reveal' ? <span className="overlay-note">Reveal mode shows the active scenario only.</span> : null}
      </div>

        <div className="playback-charts">
        <div className="chart-container playback-chart">
          {hasSeries ? (
            <ReactECharts
              ref={flightChartRef}
              option={mode === 'reveal' ? revealFlightOption : cursorFlightOption}
              style={{ height: '100%' }}
            />
          ) : (
            <div className="chart-placeholder">Run a simulation to visualize the time-series data.</div>
          )}
        </div>
        <div className="chart-container playback-chart">
          {hasSeries ? (
            <ReactECharts
              ref={thrustChartRef}
              option={mode === 'reveal' ? revealThrustOption : cursorThrustOption}
              style={{ height: '100%' }}
            />
          ) : (
            <div className="chart-placeholder">Run a simulation to visualize thrust and net g.</div>
          )}
        </div>
        <div className="chart-container playback-chart">
          {hasSeries ? (
            <ReactECharts
              ref={propChartRef}
              option={mode === 'reveal' ? revealPropOption : cursorPropOption}
              style={{ height: '100%' }}
            />
          ) : (
            <div className="chart-placeholder">Run a simulation to see mass and pressurant trends.</div>
          )}
        </div>
      </div>
    </div>
  );
}
