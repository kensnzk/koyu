// One field can be readable on several hosts. Binding and replacement
// rules describe different operations and must not be inferred from a name.
export const JOINT_FIELDS = {
  wall: { read: ["t", "half", "bottom", "top"], bind: ["t", "bottom", "top"], replace: ["plan", "section"] },
  floor: { read: ["floor", "slab", "floorBase"], bind: ["floor", "slab"], replace: ["section"] },
  ceiling: { read: ["ceiling", "ceilingTop"], bind: ["ceiling"], replace: ["section"] },
  roof: { read: ["roof", "roofBase", "roofT", "eave"], bind: ["roof", "roofT"], replace: ["section"] },
  return: { read: ["returnT"], bind: [], replace: ["plan", "section"] },
  member: { read: ["memberWidth", "memberDepth", "memberTop", "memberBase"], bind: [], replace: ["plan", "section"] },
  stair: {
    read: ["tread", "riser", "width", "waist", "rail", "step", "rise", "curb", "wall", "floor", "slab"],
    bind: [], replace: ["section"],
  },
} as const;

export type JointTarget = keyof typeof JOINT_FIELDS;
export type JointField = typeof JOINT_FIELDS[JointTarget]["read"][number];
export const readable = new Set<JointField>(Object.values(JOINT_FIELDS).flatMap(x => x.read));
export const writable = new Set<JointField>(Object.values(JOINT_FIELDS).flatMap(x => x.bind));

export function replaceable(target: JointTarget, view: "plan" | "section") {
  return Object.hasOwn(JOINT_FIELDS, target) && JOINT_FIELDS[target].replace.some(v => v === view);
}
