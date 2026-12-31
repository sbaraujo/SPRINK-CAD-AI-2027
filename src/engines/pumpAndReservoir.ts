import type { PumpConfiguration, ReservoirConfiguration } from '../types/projectModel';
import { BAR_PER_METER_H2O, GRAVITY, WATER_DENSITY_20C } from './units';

export interface PumpCurvePoint {
  flowLmin: number;
  pumpHeadM: number;
  systemHeadM: number;
  efficiencyPct: number;
  powerKw: number;
}

export interface PumpOperatingAnalysis {
  curvePoints: PumpCurvePoint[];
  dutyFlowLmin: number;
  dutyHeadM: number;
  dutyPressureBar: number;
  hydraulicPowerKw: number;
  shaftPowerKw: number;
  suctionAvailableHeadM: number;
  npshAvailableM: number;
  npshMarginM: number;
  npshOk: boolean;
  shutoffRatioPct: number; // NFPA 20 max 140%
  overloadRatioPct: number; // NFPA 20 min 65%
  reservoirRequiredM3: number;
  reservoirAutonomyMin: number;
  curveSource: 'FABRICANTE_CSV' | 'AJUSTE_QUADRATICO_NOMINAL';
  nfpa20Checks: Array<{
    rule: string;
    reference: string;
    measured: string;
    target: string;
    passed: boolean;
  }>;
}

export interface ParsedPumpCurveResult {
  points: Array<{ flowLmin: number; headM: number; efficiencyPct?: number }>;
  error?: string;
}

/**
 * Parses a manufacturer pump curve CSV (columns: flow_lmin, head_m[, efficiency_pct]).
 * Accepts comma or semicolon separators and optional header row.
 */
export function parsePumpCurveCsv(csvText: string): ParsedPumpCurveResult {
  const raw = csvText.trim();
  if (!raw) return { points: [], error: 'Ficheiro CSV vazio.' };
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const points: Array<{ flowLmin: number; headM: number; efficiencyPct?: number }> = [];

  for (const line of lines) {
    const parts = line.split(/[;,\t]/).map((p) => p.trim().replace(',', '.'));
    if (parts.length < 2) continue;
    const q = Number(parts[0]);
    const h = Number(parts[1]);
    if (!Number.isFinite(q) || !Number.isFinite(h)) continue; // skip header
    if (q < 0 || h < 0) {
      return { points: [], error: 'Valores negativos inválidos na curva da bomba.' };
    }
    const eff = parts[2] !== undefined ? Number(parts[2]) : undefined;
    points.push({
      flowLmin: q,
      headM: h,
      efficiencyPct: eff !== undefined && Number.isFinite(eff) && eff > 0 && eff <= 100 ? eff : undefined,
    });
  }

  if (points.length < 3) {
    return { points: [], error: 'Forneça pelo menos 3 pontos válidos (caudal L/min, altura m[, eficiência %]).' };
  }
  points.sort((a, b) => a.flowLmin - b.flowLmin);
  return { points };
}

// Piecewise-linear interpolation on imported manufacturer curve, or quadratic fit through (0, H0), (Qrated, Hrated), (1.5*Qrated, H150)
export function evaluatePumpHeadM(pump: PumpConfiguration, flowLmin: number): number {
  const q = Math.max(0, flowLmin);
  const custom = pump.customCurvePoints;
  if (custom && custom.length >= 2) {
    const sorted = [...custom].sort((a, b) => a.flowLmin - b.flowLmin);
    if (q <= sorted[0].flowLmin) return Math.max(0, sorted[0].headM);
    for (let i = 0; i < sorted.length - 1; i++) {
      const p0 = sorted[i];
      const p1 = sorted[i + 1];
      if (q <= p1.flowLmin) {
        const span = Math.max(1e-6, p1.flowLmin - p0.flowLmin);
        const t = (q - p0.flowLmin) / span;
        return Math.max(0, p0.headM + t * (p1.headM - p0.headM));
      }
    }
    const last = sorted[sorted.length - 1];
    const prev = sorted[sorted.length - 2];
    const slope = (last.headM - prev.headM) / Math.max(1e-6, last.flowLmin - prev.flowLmin);
    return Math.max(0, last.headM + slope * (q - last.flowLmin));
  }

  const q1 = Math.max(1, pump.ratedFlowLmin);
  const h0 = pump.shutoffHeadM;
  const h1 = pump.ratedHeadM;
  const h2 = pump.overloadHeadM;

  // H(x) = h0 + b*x + a*x^2 where x = Q / Qrated
  const x = q / q1;
  const d1 = h1 - h0;
  const d2 = h2 - h0;
  const a = (d2 - 1.5 * d1) / (2.25 - 1.5);
  const b = d1 - a;
  return Math.max(0, h0 + b * x + a * x * x);
}

export function analyzePumpAndSupply(
  pump: PumpConfiguration,
  reservoir: ReservoirConfiguration,
  systemDemandLmin: number,
  systemRequiredHeadM: number,
  staticLiftM: number
): PumpOperatingAnalysis {
  const qDesign = Math.max(50, systemDemandLmin);
  const frictionAtDesignM = Math.max(1, systemRequiredHeadM - staticLiftM);
  const rSys = frictionAtDesignM / Math.pow(qDesign, 1.852);

  const evalSystemHead = (q: number) => Math.max(0, staticLiftM + rSys * Math.pow(Math.max(0, q), 1.852));

  // Bisection to locate pump curve / system curve duty intersection
  let lo = 0;
  let hi = pump.ratedFlowLmin * 1.8;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const diff = evaluatePumpHeadM(pump, mid) - evalSystemHead(mid);
    if (diff > 0) lo = mid;
    else hi = mid;
  }
  const dutyFlowLmin = (lo + hi) / 2;
  const dutyHeadM = evaluatePumpHeadM(pump, dutyFlowLmin);
  const dutyPressureBar = dutyHeadM * BAR_PER_METER_H2O;

  const qM3s = dutyFlowLmin / 60000;
  const hydraulicPowerKw = (WATER_DENSITY_20C * GRAVITY * qM3s * dutyHeadM) / 1000;
  const eff = Math.max(0.2, Math.min(0.95, pump.efficiencyPct / 100));
  const shaftPowerKw = hydraulicPowerKw / eff;

  const maxFlowPlot = Math.max(pump.ratedFlowLmin * 1.6, systemDemandLmin * 1.3);
  const curvePoints: PumpCurvePoint[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const q = (maxFlowPlot * i) / steps;
    const hPump = evaluatePumpHeadM(pump, q);
    const hSys = evalSystemHead(q);
    // Approximate bell efficiency curve peaking near rated flow
    const rel = q / Math.max(1, pump.ratedFlowLmin);
    const eta = Math.max(0.05, eff * Math.max(0, 1 - 0.55 * Math.pow(rel - 1, 2)));
    const pKw = (WATER_DENSITY_20C * GRAVITY * (q / 60000) * hPump) / (1000 * eta);
    curvePoints.push({
      flowLmin: Math.round(q),
      pumpHeadM: Number(hPump.toFixed(2)),
      systemHeadM: Number(hSys.toFixed(2)),
      efficiencyPct: Number((eta * 100).toFixed(1)),
      powerKw: Number(pKw.toFixed(1)),
    });
  }

  const shutoffRatioPct = (pump.shutoffHeadM / Math.max(1, pump.ratedHeadM)) * 100;
  const overloadRatioPct = (pump.overloadHeadM / Math.max(1, pump.ratedHeadM)) * 100;
  const reservoirRequiredM3 = (systemDemandLmin * reservoir.durationRequiredMin) / 1000;
  const reservoirAutonomyMin = systemDemandLmin > 0 ? (reservoir.usableVolumeM3 * 1000) / systemDemandLmin : 0;

  // NPSHa = H_atm (10.33 m) - H_vapor (0.24 m @ 20°C) + H_suction - H_suctionLoss (~0.6 m est.)
  const suctionAvailableHeadM = pump.suctionPressureBar / BAR_PER_METER_H2O;
  const npshAvailableM = Math.max(0, 10.33 - 0.24 + suctionAvailableHeadM - 0.6);
  const npshMarginM = npshAvailableM - pump.npshRequiredM;
  const npshOk = npshMarginM >= 0.5;

  const nfpa20Checks = [
    {
      rule: 'Pressão máxima em caudal nulo (shutoff)',
      reference: 'NFPA 20 — §6.2.1 (indicativo)',
      measured: `${shutoffRatioPct.toFixed(1)}% da nominal`,
      target: '≤ 140%',
      passed: shutoffRatioPct <= 140,
    },
    {
      rule: 'Pressão mínima em sobrecarga (150% caudal)',
      reference: 'NFPA 20 — §6.2.1 (indicativo)',
      measured: `${overloadRatioPct.toFixed(1)}% da nominal`,
      target: '≥ 65%',
      passed: overloadRatioPct >= 65,
    },
    {
      rule: 'Caudal nominal vs. procura de projeto',
      reference: 'NFPA 20 — §4.7 / §6.2',
      measured: `${pump.ratedFlowLmin.toFixed(0)} L/min`,
      target: `≥ ${Math.ceil(systemDemandLmin * 0.67)} L/min (ponto ≤150%)`,
      passed: pump.ratedFlowLmin * 1.5 >= systemDemandLmin,
    },
    {
      rule: 'Ponto de operação acima da curva do sistema',
      reference: 'Verificação hidráulica bomba/sistema',
      measured: `${dutyPressureBar.toFixed(2)} bar @ ${dutyFlowLmin.toFixed(0)} L/min`,
      target: `≥ ${(systemRequiredHeadM * BAR_PER_METER_H2O).toFixed(2)} bar @ ${systemDemandLmin.toFixed(0)} L/min`,
      passed: dutyFlowLmin >= systemDemandLmin * 0.98,
    },
    {
      rule: 'NPSH disponível vs. requerido (cavitação)',
      reference: 'NFPA 20 — §4.15 (estimativa @ 20°C)',
      measured: `NPSHa=${npshAvailableM.toFixed(2)} m / NPSHr=${pump.npshRequiredM.toFixed(2)} m`,
      target: `Margem ≥ 0.50 m (atual: ${npshMarginM.toFixed(2)} m)`,
      passed: npshOk,
    },
    {
      rule: 'Volume útil do reservatório',
      reference: 'Autonomia de reserva',
      measured: `${reservoir.usableVolumeM3.toFixed(1)} m³ (${reservoirAutonomyMin.toFixed(0)} min)`,
      target: `≥ ${reservoirRequiredM3.toFixed(1)} m³ (${reservoir.durationRequiredMin} min)`,
      passed: reservoir.usableVolumeM3 >= reservoirRequiredM3,
    },
  ];

  return {
    curvePoints,
    dutyFlowLmin,
    dutyHeadM,
    dutyPressureBar,
    hydraulicPowerKw,
    shaftPowerKw,
    suctionAvailableHeadM,
    npshAvailableM,
    npshMarginM,
    npshOk,
    shutoffRatioPct,
    overloadRatioPct,
    reservoirRequiredM3,
    reservoirAutonomyMin,
    curveSource: pump.customCurvePoints && pump.customCurvePoints.length >= 2 ? 'FABRICANTE_CSV' : 'AJUSTE_QUADRATICO_NOMINAL',
    nfpa20Checks,
  };
}
