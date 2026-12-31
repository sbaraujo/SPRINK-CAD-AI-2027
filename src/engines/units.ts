import type { UnitSystem } from '../types/projectModel';

export const GRAVITY = 9.80665; // m/s²
export const WATER_DENSITY_20C = 998.2; // kg/m³
export const WATER_KINEMATIC_VISCOSITY_20C = 1.003e-6; // m²/s
export const BAR_PER_METER_H2O = (WATER_DENSITY_20C * GRAVITY) / 1e5; // ~0.09789 bar/m

export function metersToFeet(m: number): number {
  return m * 3.280839895;
}

export function feetToMeters(ft: number): number {
  return ft / 3.280839895;
}

export function mmToInches(mm: number): number {
  return mm / 25.4;
}

export function inchesToMm(inches: number): number {
  return inches * 25.4;
}

export function barToPsi(bar: number): number {
  return bar * 14.5037738;
}

export function psiToBar(psi: number): number {
  return psi / 14.5037738;
}

export function barToMeterH2O(bar: number): number {
  return bar / BAR_PER_METER_H2O;
}

export function meterH2OToBar(m: number): number {
  return m * BAR_PER_METER_H2O;
}

export function barToKpa(bar: number): number {
  return bar * 100;
}

export function lminToGpm(lmin: number): number {
  return lmin * 0.2641720524;
}

export function gpmToLmin(gpm: number): number {
  return gpm / 0.2641720524;
}

export function lminToM3h(lmin: number): number {
  return lmin * 0.06;
}

export function lminToLs(lmin: number): number {
  return lmin / 60;
}

export function m2ToFt2(m2: number): number {
  return m2 * 10.7639104;
}

export function kMetricToKImperial(kMetric: number): number {
  // K_metric = L/min/sqrt(bar), K_imp = gpm/sqrt(psi)
  return kMetric * 0.06936;
}

export function formatLength(m: number, units: UnitSystem, decimals = 2): string {
  if (units === 'IMPERIAL') return `${metersToFeet(m).toFixed(decimals)} ft`;
  return `${m.toFixed(decimals)} m`;
}

export function formatPressure(bar: number, units: UnitSystem, decimals = 2): string {
  if (units === 'IMPERIAL') return `${barToPsi(bar).toFixed(decimals)} psi`;
  return `${bar.toFixed(decimals)} bar`;
}

export function formatFlow(lmin: number, units: UnitSystem, decimals = 1): string {
  if (units === 'IMPERIAL') return `${lminToGpm(lmin).toFixed(decimals)} gpm`;
  return `${lmin.toFixed(decimals)} L/min`;
}

export function formatVelocity(ms: number, units: UnitSystem, decimals = 2): string {
  if (units === 'IMPERIAL') return `${metersToFeet(ms).toFixed(decimals)} ft/s`;
  return `${ms.toFixed(decimals)} m/s`;
}

export function formatArea(m2: number, units: UnitSystem, decimals = 1): string {
  if (units === 'IMPERIAL') return `${m2ToFt2(m2).toFixed(decimals)} ft²`;
  return `${m2.toFixed(decimals)} m²`;
}

export function waterViscosityAtTemp(tempC: number): number {
  // Vogel/empirical kinematic viscosity of water (m²/s), valid 5..60 C
  const t = Math.max(5, Math.min(60, tempC));
  const mu = 2.414e-5 * Math.pow(10, 247.8 / (t + 273.15 - 140));
  const rho = 1000 * (1 - ((t + 288.9414) / (508929.2 * (t + 68.12963))) * Math.pow(t - 3.9863, 2));
  return mu / rho;
}

export function waterDensityAtTemp(tempC: number): number {
  const t = Math.max(5, Math.min(60, tempC));
  return 1000 * (1 - ((t + 288.9414) / (508929.2 * (t + 68.12963))) * Math.pow(t - 3.9863, 2));
}
