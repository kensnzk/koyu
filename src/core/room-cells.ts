import type { FormBody } from "./bodies.js";

/** Follow matching rings in each occupied cell of one room. An intermediate
 * wall station splits the volume without introducing a finish. Keep the
 * actual first and last bodies so consumers still have both edge slopes. */
export function roomCells(bodies: FormBody[]) {
  const starts = new Map<string, FormBody>();
  const next = new Map<FormBody, FormBody>();
  const upper = new Set<FormBody>();
  if (bodies.length > 1) {
    // Only join strictly rising cells. This also prevents cycles in
    // malformed inputs with zero height or an inverted elevation.
    const rising=bodies.filter(b=>b.cap && b.top.length && b.top.length===b.bottom.length &&
      b.top.every((z,i)=>z>b.bottom[i]!));
    for (const b of rising) if (b.bottom.every(z => z === b.bottom[0]))
      starts.set(JSON.stringify([b.poly, b.bottom]), b);
    for (const b of rising) if (b.top.every(z => z === b.top[0])) {
      const above = starts.get(JSON.stringify([b.cap, b.top]));
      if (above) {
        next.set(b, above);
        upper.add(above);
      }
    }
  }
  return bodies.filter(b => !upper.has(b)).map(base => {
    let head = base;
    while (next.has(head)) head = next.get(head)!;
    return { base, head };
  });
}
