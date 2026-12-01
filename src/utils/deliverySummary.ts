// Pure calculations for the Today's Deliveries page: how much milk is going out,
// and how long each subscription has left.

export interface MilkItem {
  name: string;
  unit: string;
  qty: number;
}

export interface MilkTotals {
  litres: number;
  /** Bottles of each size, in millilitres, largest first. */
  sizes: { ml: number; count: number }[];
}

/** "1 L Glass Bottle" → 1000, "500ml" → 500, "Half Litre" → 500; null when it is not a volume. */
export function volumeMl(text: string): number | null {
  const t = (text || '').toLowerCase();
  if (/\bhalf[\s-]*(a[\s-]*)?(l|ltr|litre|liter)\b/.test(t) || /(½|\b1\/2)\s*(l|ltr|litre|liter)\b/.test(t)) return 500;
  const m = t.match(/(\d+(?:\.\d+)?)\s*(ml|litres?|liters?|ltrs?|l)(?![a-z])/);
  if (!m) return null;
  const n = Number(m[1]);
  return Math.round(m[2] === 'ml' ? n : n * 1000);
}

/** Plain milk only: not buttermilk, flavoured milk or things made from milk. */
export function isPlainMilk(name: string): boolean {
  const n = (name || '').toLowerCase();
  return n.includes('milk') && !/butter\s*milk|flavou?r|shake|sweet|peda|powder/.test(n);
}

export function milkTotals(items: MilkItem[]): MilkTotals {
  const bySize = new Map<number, number>();
  for (const item of items) {
    if (!isPlainMilk(item.name)) continue;
    const ml = volumeMl(item.unit) ?? volumeMl(item.name);
    if (!ml) continue;
    bySize.set(ml, (bySize.get(ml) ?? 0) + (item.qty || 0));
  }
  const sizes = Array.from(bySize, ([ml, count]) => ({ ml, count })).sort((a, b) => b.ml - a.ml);
  return { litres: sizes.reduce((n, s) => n + s.ml * s.count, 0) / 1000, sizes };
}

export const sizeLabel = (ml: number): string =>
  ml === 1000 ? '1 litre' : ml === 500 ? 'Half litre' : ml > 1000 ? `${ml / 1000} litre` : `${ml} ml`;

/** Whole days from one 'yyyy-MM-dd' to another. */
export function dayGap(from: string, to: string): number {
  const utc = (k: string) => { const [y, m, d] = k.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** Days left after today, in words. */
export function daysLeftLabel(today: string, endDate: string | null): string {
  if (!endDate) return 'No end date';
  const left = dayGap(today, endDate);
  if (left < 0) return 'Ended';
  if (left === 0) return 'Ends today';
  return `${left} day${left === 1 ? '' : 's'} left`;
}
