import type { DistanceUnit, WeightUnit } from "./types";

const LB_PER_KG = 2.2046226218;
const KM_PER_MI = 1.609344;

export function convertWeight(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return value;
  return from === "kg" ? value * LB_PER_KG : value / LB_PER_KG;
}

export function convertDistance(value: number, from: DistanceUnit, to: DistanceUnit): number {
  if (from === to) return value;
  return from === "km" ? value / KM_PER_MI : value * KM_PER_MI;
}

export function round(value: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formatWeight(value: number, unit: WeightUnit, decimals = 1): string {
  return `${round(value, decimals).toLocaleString()} ${unit}`;
}

export function formatDistance(value: number, unit: DistanceUnit, decimals = 1): string {
  return `${round(value, decimals).toLocaleString()} ${unit}`;
}

/** Parses user input like "82.5" or "82,5". Returns null for blank or invalid input. */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (s === "") return null;
  if (!/^\d{0,5}(\.\d{0,3})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
