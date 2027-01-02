import type { PumpConfiguration, ReservoirConfiguration } from '../types/projectModel';
import { GRAVITY, waterDensityAtTemp, waterViscosityAtTemp } from './units';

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
  npshFluidTempC: number;
  npshAltitudeM: number;
  atmosphericHeadM: number;
  vaporHeadM: number;
  suctionLossAt150M: number;
  shutoffRatioPct: number; // NFPA 20 max 140%
  overloadRatioPct: number; // NFPA 20 min 65%
  reservoirRequiredM3: number;
  reservoirAutonomyMin: number;
  curveSource: 'FABRICANTE_CSV' | 'AJUSTE_QUADRATICO_NOMINAL';
  curveExtrapolated: boolean;
  warnings: string[];
  nfpa20Checks: Array<{
    rule: string;
    reference: string;
    measured: string;
    target: string;
    passed: boolean;
  }>;
}

export interface PumpAnalysisEnvOptions {
  fluidTempC?: number;
  altitudeM?: number;
  suctionPipeDnMm?: number;
  suctionLengthM?: number;
  suctionLiftM?: number; // positive when suction is negative lift (below pump centerline)
  suctionExtraLossM?: number;
  extraFlowLmin?: number; // e.g., simultaneous hydrant allowance for reservoir check
}

export interface ParsedPumpCurveResult {
  points: Array<{ flowLmin: number; headM: number; efficiencyPct?: number }>;
  error?: string;
}

/**
 * Water saturation vapor pressure (kPa) via Buck/Magnus approximation for 0..100 °C.
 */
export function waterVaporPressureKpa(tempC: number): number {
  const T = Math.max(0, Math.min(100, tempC));
  return 0.61121 * Math.exp((18.678 - T / 234.5) * (T / (257.14 + T)));
}

/**
 * Standard ISA atmospheric pressure (kPa) vs. altitude above sea level (m).
 */
export function atmosphericPressureKpa(altitudeM: number): number {
  const h = Math.max(-500, Math.min(5000, altitudeM));
  return 101.325 * Math.pow(1 - 2.25577e-5 * h, 5.25588);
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

/**
 * Evaluates pump head H(Q) with explicit controlled extrapolation flag.
 * For imported CSV curves, values outside [Q_min, Q_max] are CLAMPED (no silent linear
 * extrapolation) and flagged with `extrapolated: true`.
 */
export function evaluatePumpHeadMEx(
  pump: PumpConfiguration,
  flowLmin: number
): { headM: number; extrapolated: boolean } {
  const q = Math.max(0, flowLmin);
  const custom = pump.customCurvePoints;
  if (custom && custom.length >= 2) {
    const sorted = [...custom].sort((a, b) => a.flowLmin - b.flowLmin);
    if (q < sorted[0].flowLmin) {
      return { headM: Math.max(0, sorted[0].headM), extrapolated: true };
    }
    if (q === sorted[0].flowLmin) {
      return { headM: Math.max(0, sorted[0].headM), extrapolated: false };
    }
    for (let i = 0; i < sorted.length - 1; i++) {
      const p0 = sorted[i];
      const p1 = sorted[i + 1];
      if (q <= p1.flowLmin) {
        const span = Math.max(1e-6, p1.flowLmin - p0.flowLmin);
        const t = (q - p0.flowLmin) / span;
        return { headM: Math.max(0, p0.headM + t * (p1.headM - p0.headM)), extrapolated: false };
      }
    }
    // Beyond max measured point: hold last measured head conservatively & flag extrapolation
    const last = sorted[sorted.length - 1];
    return { headM: Math.max(0, last.headM), extrapolated: true };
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
  return {
    headM: Math.max(0, h0 + b * x + a * x * x),
    extrapolated: x > 1.55,
  };
}

// Backward-compatible wrapper returning head (m)
export function evaluatePumpHeadM(pump: PumpConfiguration, flowLmin: number): number {
  return evaluatePumpHeadMEx(pump, flowLmin).headM;
}

function estimateSuctionFrictionLossM(
  flowLmin: number,
  dnMm: number,
  lengthM: number,
  tempC: number
): number {
  const qM3s = Math.max(0, flowLmin) / 60000;
  const dM = Math.max(0.05, dnMm / 1000);
  const area = (Math.PI * dM * dM) / 4;
  const v = qM3s / area;
  if (v < 1e-6) return 0;
  const nu = waterViscosityAtTemp(tempC);
  const re = (v * dM) / Math.max(nu, 1e-8);
  const eps = 0.045 / 1000; // steel pipe roughness
  const f =
    re <= 2300
      ? 64 / Math.max(re, 1)
      : 0.25 / Math.pow(Math.log10(eps / (3.7 * dM) + 5.74 / Math.pow(re, 0.9)), 2);
  // Include typical suction fittings (foot/strainer/gate/reducer/elbow K_total ≈ 3.2)
  const kLocal = 3.2;
  return ((f * Math.max(1, lengthM)) / dM + kLocal) * ((v * v) / (2 * GRAVITY));
}

export function analyzePumpAndSupply(
  pump: PumpConfiguration,
  reservoir: ReservoirConfiguration,
  systemDemandLmin: number,
  systemRequiredHeadM: number,
  staticLiftM: number,
  env: PumpAnalysisEnvOptions = {}
): PumpOperatingAnalysis {
  const tempC = env.fluidTempC ?? 20;
  const altitudeM = env.altitudeM ?? 0;
  const rho = waterDensityAtTemp(tempC);
  const mToBar = (rho * GRAVITY) / 1e5;
  const warnings: string[] = [];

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
  const dutyEval = evaluatePumpHeadMEx(pump, dutyFlowLmin);
  const dutyHeadM = dutyEval.headM;
  const dutyPressureBar = dutyHeadM * mToBar;
  if (dutyEval.extrapolated) {
    warnings.push(
      `Curva da bomba extrapolada/limitada em Q=${dutyFlowLmin.toFixed(0)} L/min (fora da faixa certificada). Confirmar curva do fabricante.`
    );
  }

  const qM3s = dutyFlowLmin / 60000;
  const hydraulicPowerKw = (rho * GRAVITY * qM3s * dutyHeadM) / 1000;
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
    const pKw = (rho * GRAVITY * (q / 60000) * hPump) / (1000 * eta);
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

  const totalCombinedFlowLmin = Math.max(0, systemDemandLmin + (env.extraFlowLmin ?? 0));
  const reservoirRequiredM3 = (totalCombinedFlowLmin * reservoir.durationRequiredMin) / 1000;
  const reservoirAutonomyMin = totalCombinedFlowLmin > 0 ? (reservoir.usableVolumeM3 * 1000) / totalCombinedFlowLmin : 0;

  // Rigorous NPSHa at 150% overload flow considering altitude, temperature, vapor pressure & suction geometry
  const pAtmKpa = atmosphericPressureKpa(altitudeM);
  const pVapKpa = waterVaporPressureKpa(tempC);
  const atmosphericHeadM = (pAtmKpa * 1000) / (rho * GRAVITY);
  const vaporHeadM = (pVapKpa * 1000) / (rho * GRAVITY);
  const suctionStaticM =
    env.suctionLiftM !== undefined && env.suctionLiftM > 0
      ? -env.suctionLiftM
      : pump.suctionPressureBar / mToBar;
  const overloadFlowLmin = Math.max(systemDemandLmin, pump.ratedFlowLmin * 1.5);
  const suctionLossAt150M =
    estimateSuctionFrictionLossM(
      overloadFlowLmin,
      env.suctionPipeDnMm ?? 150,
      env.suctionLengthM ?? 6,
      tempC
    ) + (env.suctionExtraLossM ?? 0);

  const npshAvailableM = atmosphericHeadM - vaporHeadM + suctionStaticM - suctionLossAt150M;
  const npshMarginM = npshAvailableM - pump.npshRequiredM;
  const npshOk = npshMarginM >= 0.5;
  if (!npshOk) {
    warnings.push(
      `Risco de cavitação a 150% (${overloadFlowLmin.toFixed(0)} L/min): NPSHa=${npshAvailableM.toFixed(2)} m vs. NPSHr=${pump.npshRequiredM.toFixed(2)} m (T=${tempC}°C, alt=${altitudeM} m).`
    );
  }

  const nfpa20Checks = [
    {
      rule: 'Pressão máxima em caudal nulo (shutoff)',
      reference: 'Curva de bomba (≤140% nominal)',
      measured: `${shutoffRatioPct.toFixed(1)}% da nominal`,
      target: '≤ 140%',
      passed: shutoffRatioPct <= 140,
    },
    {
      rule: 'Pressão mínima em sobrecarga (150% caudal)',
      reference: 'Curva de bomba (≥65% nominal)',
      measured: `${overloadRatioPct.toFixed(1)}% da nominal`,
      target: '≥ 65%',
      passed: overloadRatioPct >= 65,
    },
    {
      rule: 'Caudal nominal vs. procura de projeto',
      reference: 'Dimensionamento nominal (≤150%)',
      measured: `${pump.ratedFlowLmin.toFixed(0)} L/min`,
      target: `≥ ${Math.ceil(systemDemandLmin * 0.67)} L/min (ponto ≤150%)`,
      passed: pump.ratedFlowLmin * 1.5 >= systemDemandLmin,
    },
    {
      rule: 'Ponto de operação acima da curva do sistema',
      reference: 'Verificação hidráulica bomba/sistema',
      measured: `${dutyPressureBar.toFixed(2)} bar @ ${dutyFlowLmin.toFixed(0)} L/min${dutyEval.extrapolated ? ' [EXTRAP.]' : ''}`,
      target: `≥ ${(systemRequiredHeadM * mToBar).toFixed(2)} bar @ ${systemDemandLmin.toFixed(0)} L/min`,
      passed: dutyFlowLmin >= systemDemandLmin * 0.98 && !dutyEval.extrapolated,
    },
    {
      rule: 'NPSH disponível a 150% vs. requerido (cavitação)',
      reference: `T=${tempC}°C · Alt=${altitudeM} m · Patm=${pAtmKpa.toFixed(1)} kPa · Pv=${pVapKpa.toFixed(2)} kPa`,
      measured: `NPSHa=${npshAvailableM.toFixed(2)} m / NPSHr=${pump.npshRequiredM.toFixed(2)} m (hf_suc=${suctionLossAt150M.toFixed(2)} m)`,
      target: `Margem ≥ 0.50 m (atual: ${npshMarginM.toFixed(2)} m)`,
      passed: npshOk,
    },
    {
      rule: 'Volume útil do reservatório',
      reference: 'Autonomia de reserva (cenário combinado)',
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
    suctionAvailableHeadM: suctionStaticM,
    npshAvailableM: Math.max(0, npshAvailableM),
    npshMarginM,
    npshOk,
    npshFluidTempC: tempC,
    npshAltitudeM: altitudeM,
    atmosphericHeadM,
    vaporHeadM,
    suctionLossAt150M,
    shutoffRatioPct,
    overloadRatioPct,
    reservoirRequiredM3,
    reservoirAutonomyMin,
    curveSource: pump.customCurvePoints && pump.customCurvePoints.length >= 2 ? 'FABRICANTE_CSV' : 'AJUSTE_QUADRATICO_NOMINAL',
    curveExtrapolated: dutyEval.extrapolated,
    warnings,
    nfpa20Checks,
  };
}
