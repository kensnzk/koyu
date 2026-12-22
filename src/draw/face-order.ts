// A projected vertex retains the distance along the view axis. Splitting a
// polygon at a plane preserves both its source reference and that distance.
export type Vertex = [number, number, number];
export type Face = { ring: Vertex[]; fill: string; attrs?: string };
type Plane = (p: Vertex) => number;

function planeOf(ring: Vertex[]): Plane | undefined {
  const [x, y, z] = ring[0]!;
  for (let i = 2; i < ring.length; i++) {
    const [u, v, w] = ring[i - 1]!,
      [s, t, r] = ring[i]!;
    const det = (u - x) * (t - y) - (s - x) * (v - y);
    if (Math.abs(det) < 1e-6) continue;
    const a = ((w - z) * (t - y) - (r - z) * (v - y)) / det;
    const b = ((u - x) * (r - z) - (s - x) * (w - z)) / det;
    return (p) => p[2] - z - a * (p[0] - x) - b * (p[1] - y);
  }
  return undefined;
}

const eps = 1e-5;
function classify(face: Face, plane: Plane) {
  let side = 0;
  for (const p of face.ring) {
    const d = plane(p);
    if (d > eps) side |= 1;
    if (d < -eps) side |= 2;
  }
  return side;
}

// Prefer a balanced split through existing faces. Sampling affects only cost.
function pivot(faces: Face[]) {
  let choice: { face: Face; plane: Plane } | undefined,
    best = Infinity;
  for (let i = 0; i < faces.length; i += Math.ceil(faces.length / 9)) {
    const face = faces[i]!,
      plane = planeOf(face.ring);
    if (!plane) continue;
    let a = 0,
      b = 0,
      splits = 0;
    for (let j = 0; j < faces.length; j += Math.ceil(faces.length / 96)) {
      const side = classify(faces[j]!, plane);
      if (side === 3) splits++;
      else if (side === 1) a++;
      else if (side === 2) b++;
    }
    const cost = Math.max(a, b) + splits * 4;
    if (cost < best) {
      best = cost;
      choice = { face, plane };
    }
  }
  return choice;
}

export function paintInDepthOrder(faces: Face[], paint: (f: Face) => void) {
  if (!faces.length) return;
  const anchor = pivot(faces);
  if (!anchor) {
    // A sample may contain only edge-on faces.
    for (const f of faces)
      if (planeOf(f.ring)) {
        paintInDepthOrder([f, ...faces.filter((g) => g !== f)], paint);
        return;
      }
    return;
  }
  const { plane } = anchor;
  const behind: Face[] = [],
    on: Face[] = [],
    front: Face[] = [];
  for (const f of faces) {
    const side = f === anchor.face ? 0 : classify(f, plane);
    if (side === 0) on.push(f);
    else if (side === 1) front.push(f);
    else if (side === 2) behind.push(f);
    else {
      const a: Vertex[] = [],
        b: Vertex[] = [];
      let p = f.ring.at(-1)!,
        s = plane(p);
      for (const q of f.ring) {
        const t = plane(q);
        if ((s > eps && t < -eps) || (s < -eps && t > eps)) {
          const k = s / (s - t);
          const mid: Vertex = [p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1]), p[2] + k * (q[2] - p[2])];
          a.push(mid);
          b.push(mid);
        }
        if (t >= -eps) a.push(q);
        if (t <= eps) b.push(q);
        p = q;
        s = t;
      }
      behind.push({ ...f, ring: b });
      front.push({ ...f, ring: a });
    }
  }
  paintInDepthOrder(behind, paint);
  for (const face of on) paint(face);
  paintInDepthOrder(front, paint);
}
