import { arc } from "./chain.js";
import { resolveSpans } from "./curve-frame.js";
import { type Curve, type Model, type Pt, SourceError } from "./model.js";
export type Cubic = [Pt, Pt, Pt, Pt];
export type Knot = Pt & { d: number; t: number; nx: number; ny: number };
const mix = (a: Pt, b: Pt, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
function split([a, b, c, d]: Cubic, t: number): [Cubic, Cubic] {
  const i = mix(a, b, t),
    j = mix(b, c, t),
    k = mix(c, d, t),
    l = mix(i, j, t),
    r = mix(j, k, t),
    p = mix(l, r, t);
  return [
    [a, i, l, p],
    [p, r, k, d],
  ];
}
function pos([a, b, c, d]: Cubic, t: number): Pt {
  const s = 1 - t,
    u = s * s * s,
    v = 3 * s * s * t,
    w = 3 * s * t * t,
    q = t * t * t;
  return { x: a.x * u + b.x * v + c.x * w + d.x * q, y: a.y * u + b.y * v + c.y * w + d.y * q };
}
function velocity([a, b, c, d]: Cubic, t: number) {
  const s = 1 - t;
  return {
    x: 3 * (s * s * (b.x - a.x) + 2 * s * t * (c.x - b.x) + t * t * (d.x - c.x)),
    y: 3 * (s * s * (b.y - a.y) + 2 * s * t * (c.y - b.y) + t * t * (d.y - c.y)),
  };
}
const nodes = [0.18343464249565, 0.525532409916329, 0.796666477413627, 0.960289856497536];
const weights = [0.362683783378362, 0.313706645877887, 0.222381034453374, 0.101228536290376];
function integral(c: Cubic, a: number, b: number, area = false) {
  let sum = 0;
  for (let j = 0; j < 4; j++)
    for (const sign of [-1, 1]) {
      const t = (a + b + sign * (b - a) * nodes[j]!) / 2,
        v = velocity(c, t);
      sum += weights[j]! * (area ? pos(c, t).y * v.x : Math.hypot(v.x, v.y));
    }
  return ((b - a) * sum) / 2;
}
function distance(a: Pt, b: Pt, p: Pt) {
  return Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
}
function cubics(data: [Cubic], decl: Curve, tol: number) {
  const spans: Cubic[] = [],
    samples: Knot[] = [];
  let d = 0;
  const fail = (msg: string): never => {
    throw new SourceError(decl.line, decl.path + " " + msg);
  };
  if (!decl.steps.length) fail("needs a cubic span");
  function knot(i: number, t: number, d: number): Knot {
    const c = spans[i]!,
      v = velocity(c, t),
      l = Math.hypot(v.x, v.y);
    if (l < 1e-9) fail("has a singular tangent");
    return { ...pos(c, t), nx: -v.y / l, ny: v.x / l, t: i + t, d };
  }
  for (const [i, c] of data.entries()) {
    const dx = c[3].x - c[0].x,
      dy = c[3].y - c[0].y;
    for (const t of [0, 1]) {
      const v = velocity(c, t);
      if (Math.hypot(v.x, v.y) < 1e-8 || v.x * dx + v.y * dy < -1e-6) fail("a handle reverses at a span endpoint");
    }
    spans.push(c);
    samples.push(knot(0, 0, 0));
    function flatten(part: Cubic, a: number, b: number) {
      if (
        Math.max(distance(part[0], part[3], part[1]), distance(part[0], part[3], part[2])) > tol ||
        Math.hypot(part[3].x - part[0].x, part[3].y - part[0].y) > 350
      ) {
        const [l, r] = split(part, 0.5);
        flatten(l, a, (a + b) / 2);
        flatten(r, (a + b) / 2, b);
      } else {
        d += integral(c, a, b);
        samples.push(knot(i, b, d));
      }
    }
    flatten(c, 0, 1);
  }
  function locate(key: "d" | "x", v: number) {
    if (v < samples[0]![key] - 1e-5 || v > samples.at(-1)![key] + 1e-5) return fail("station outside curve");
    let l = 0,
      r = samples.length - 1;
    while (r - l > 1) {
      const k = (l + r) >> 1;
      if (samples[k]![key] < v) l = k;
      else r = k;
    }
    const a = samples[l]!,
      b = samples[r]!;
    if (Math.abs(v - a[key]) < 1e-7) return a;
    if (Math.abs(v - b[key]) < 1e-7) return b;
    const i = Math.floor(a.t),
      c = spans[i]!;
    let lo = a.t - i,
      hi = b.t - i;
    for (let j = 0; j < 36; j++) {
      const t = (lo + hi) / 2,
        at = key === "d" ? a.d + integral(c, a.t - i, t) : pos(c, t).x;
      if (at < v) lo = t;
      else hi = t;
    }
    const t = (lo + hi) / 2;
    return knot(i, t, a.d + integral(c, a.t - i, t));
  }
  const at = (x: number) => locate("x", x);
  function range(l: number, r: number) {
    const a = locate("d", l),
      b = locate("d", r);
    return spans.flatMap((c, i) => {
      const t0 = Math.max(0, a.t - i),
        t1 = Math.min(1, b.t - i);
      if (t1 <= t0) return [];
      const pre = split(c, t1)[0];
      return [split(pre, t0 / t1)[1]];
    });
  }
  return {
    circle: undefined,
    name: decl.path,
    spans,
    samples,
    length: d,
    at,
    range,
    byDistance: (d: number) => locate("d", d),
    area: (x0: number, x1: number) => range(x0, x1).reduce((a, c) => a + integral(c, 0, 1, true), 0),
  };
}

function circular([start, via, end]: [Pt,Pt,Pt],decl: Curve, tol: number) {
  const { center, radius: r, ccw } = arc(start,via,end,decl.line);
  const { x: cx, y: cy } = center;
  const a = Math.atan2(start.y - cy, start.x - cx),
    tau = 2 * Math.PI;
  const turn = ((Math.atan2(end.y - cy, end.x - cx) - a + tau) % tau) - (ccw ? 0 : tau);
  const length = Math.abs(turn * r),
    sgn = Math.sign(turn);
  function byDistance(d: number) {
    const t = d / length,
      theta = a + turn * t,
      u = Math.cos(theta),
      v = Math.sin(theta);
    return { x: cx + r * u, y: cy + r * v, nx: -sgn * u, ny: -sgn * v, d, t };
  }
  const n = Math.max(
    2,
    Math.ceil(Math.abs(turn) / (2 * Math.acos(Math.max(-1, 1 - tol / r)))),
    Math.ceil(length / 350),
  );
  const samples = Array.from({ length: n + 1 }, (_, i) => byDistance((i * length) / n));
  const primitive = (d: number) => {
    const t = a + (sgn * d) / r;
    return r * cy * Math.cos(t) - r * r * (t / 2 - Math.sin(2 * t) / 4);
  };
  return {
    circle: { cx, cy, r, a, turn },
    name: decl.path,
    spans: [] as Cubic[],
    samples,
    length,
    byDistance,
    range: (_a: number, _b: number): Cubic[] => [],
    area: (l: number, h: number) => primitive(h) - primitive(l),
    at: (x: number) => {
      let l = 0,
        h = length;
      for (let j = 0; j < 50; j++) {
        const mid = (l + h) / 2;
        if (byDistance(mid).x < x) l = mid;
        else h = mid;
      }
      return byDistance((l + h) / 2);
    },
  };
}
export type Spline = ReturnType<typeof cubics> | ReturnType<typeof circular>;

/** Preserve exact circular lengths and area integrals across mixed chains.
 * At a corner offset along the intersection of both endpoint normals. */
export function spline(m: Model, decl: Curve, tol = 0.45): Spline {
  const data = resolveSpans(m,decl);
  if (data.length===1) {
    const one=data[0]!;
    return one.length===3 ? circular(one,decl,tol) : cubics([one],decl,tol);
  }
  const samples: Knot[] = [], joints: Knot[] = [];
  let length=0;
  const parts=data.map((vertices,i)=>{
    const part=vertices.length===3 ? circular(vertices,decl,tol) : cubics([vertices],decl,tol);
    const start=length;
    if (i) {
      const a=samples.at(-1)!, b=part.samples[0]!;
      const scale=1+a.nx*b.nx+a.ny*b.ny;
      if (scale < 1e-7) throw new SourceError(decl.line,"A path doubles back at a joint",decl.file);
      a.nx=(a.nx+b.nx)/scale;
      a.ny=(a.ny+b.ny)/scale;
      joints.push(a);
    }
    for(const q of part.samples.slice(i ? 1 : 0)) samples.push({...q,t:q.t+i,d:q.d+start});
    length+=part.length;
    return {part,start,end:length};
  });
  const byDistance=(d:number)=>{
    const joint=joints.find(j=>Math.abs(j.d-d)<1e-7);
    if (joint) return joint;
    const {part,start}=parts.find(q=>d<=q.end) ?? parts.at(-1)!;
    return {...part.byDistance(d-start),d};
  };
  const slice=(l:number,h:number)=>parts.flatMap(({part,start,end})=>
    start>=h || end<=l ? [] : [{part,l:Math.max(l-start,0),h:Math.min(h,end)-start}]);
  return {name:decl.path, circle:undefined, samples,length, byDistance,
    spans:parts.flatMap(({part})=>part.spans),
    range:(l,h)=>slice(l,h).flatMap(q=>q.part.range(q.l,q.h)),
    area:(l,h)=>slice(l,h).reduce((s,q)=>s+q.part.area(q.l,q.h),0),
    at:(x:number)=>{
      let a=0,b=length;
      for(let i=0;i<50;i++) {
        const d=(a+b)/2;
        if(byDistance(d).x<x) a=d; else b=d;
      }
      return byDistance((a+b)/2);
    }};
}

// The increasing station follows the resolved host segment, including a reversed source.
export function spanOn(curve: Spline, start: Pt, end: Pt) {
  const station = (p: Pt) => {
    const sample = curve.samples.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-5);
    if (sample) return sample.d;
    if (curve.samples.every((q, i, list) => !i || q.x > list[i - 1]!.x)) {
      const q = curve.at(p.x);
      if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-5) return q.d;
    }
    throw Error("Curve must meet the grid endpoints of " + curve.name);
  };
  const a = station(start),
    b = station(end),
    sign = b > a ? 1 : -1;
  const l = Math.min(a, b),
    h = Math.max(a, b);
  const spans = curve.range(l, h);
  const byDistance = (s: number) => {
    const q = curve.byDistance(a + sign * s);
    return { ...q, nx: sign * q.nx, ny: sign * q.ny };
  };
  // Integral of y dx on the chord minus that on the curve, oriented with the wall.
  const extra = ((end.x - start.x) * (start.y + end.y)) / 2 - sign * curve.area(l, h);
  return {
    len: h - l,
    extra,
    byDistance,
    spans: sign > 0 ? spans : spans.reverse().map((c) => c.reverse() as Cubic),
    stations: curve.samples.filter((q) => q.d > l && q.d < h).map((q) => sign * (q.d - a)),
  };
}
