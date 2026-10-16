// Pure helpers for splitting revenue across projects and people.

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Percentages that split evenly and always add up to exactly 100. */
export function equalPercents(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor((100 / count) * 1000) / 1000;
  const out = Array.from({ length: count }, () => base);
  out[count - 1] = Math.round((100 - base * (count - 1)) * 1000) / 1000;
  return out;
}

/** Splits an amount by percentages; the last share absorbs rounding cents. */
export function allocateByPercent(amount: number, percents: number[]): number[] {
  let used = 0;
  return percents.map((p, i) => {
    if (i === percents.length - 1) return round2(amount - used);
    const v = round2((amount * p) / 100);
    used += v;
    return v;
  });
}

/** Splits an amount by weights (e.g. seconds worked). Returns [] when no weight. */
export function allocateByWeight<K>(amount: number, weights: Map<K, number>): { key: K; percent: number; amount: number }[] {
  const entries = [...weights.entries()].filter(([, w]) => w > 0);
  const total = entries.reduce((a, [, w]) => a + w, 0);
  if (!total) return [];
  const percents = entries.map(([, w]) => (w / total) * 100);
  const amounts = allocateByPercent(amount, percents);
  return entries.map(([key], i) => ({ key, percent: percents[i] ?? 0, amount: amounts[i] ?? 0 }));
}

export const percentTotal = (values: number[]) =>
  Math.round(values.reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0) * 1000) / 1000;
