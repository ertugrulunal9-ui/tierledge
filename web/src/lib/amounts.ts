/** Lifts a half that has no exact binary form (27.175) back to a half, so it rounds up as on an invoice. */
export const HALF_SLACK = 1e-7;

export function round2(v: number): number {
  return Math.round(v * 100 + HALF_SLACK) / 100;
}

/** A number for a formula. The Rust engine rounds the same way, so both print the same text. */
export function fixed(v: number, digits: number): string {
  const p = 10 ** digits;
  return (Math.round(v * p + HALF_SLACK) / p).toFixed(digits);
}

/** Like `fixed`, with a third and fourth decimal when they are not zero: $0.10, but $0.0375. */
export const exact = (v: number): string => fixed(v, 4).replace(/0{1,2}$/, '');

export const countOf = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
