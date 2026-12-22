/**
 * Min/max decimation for charts: a canvas a few hundred pixels wide cannot show a million
 * points, but dropping points must not hide peaks. Each bucket keeps its minimum and maximum
 * (in time order), so the drawn envelope is the same as the full series'.
 */
export interface XY {
  x: Float64Array;
  y: Float64Array;
}

export function decimateMinMax(x: Float64Array, y: Float64Array, maxPoints: number): XY {
  const n = x.length;
  if (n <= maxPoints) return { x, y };
  const buckets = Math.max(1, Math.floor(maxPoints / 2));
  const outX: number[] = [];
  const outY: number[] = [];
  const push = (i: number) => {
    outX.push(x[i] as number);
    outY.push(y[i] as number);
  };
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor((b * n) / buckets);
    const end = Math.floor(((b + 1) * n) / buckets);
    let lo = -1;
    let hi = -1;
    for (let i = start; i < end; i++) {
      const v = y[i] as number;
      if (Number.isNaN(v)) continue;
      if (lo === -1 || v < (y[lo] as number)) lo = i;
      if (hi === -1 || v > (y[hi] as number)) hi = i;
    }
    if (lo === -1) {
      push(start); // an all-NaN bucket stays a gap
    } else if (lo === hi) {
      push(lo);
    } else {
      push(Math.min(lo, hi));
      push(Math.max(lo, hi));
    }
  }
  return { x: Float64Array.from(outX), y: Float64Array.from(outY) };
}
