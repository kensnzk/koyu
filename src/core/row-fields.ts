// Closed rows consume their fields during parsing. They never carry arbitrary metadata.
const sides = ["left", "right"] as const;
export const directions = ["N", "E", "S", "W"] as const;
const projections = ["plan", "section", "both", "local"] as const;

// These fields are checked during parsing or run validation, separately
// from the generic ATT checks on an attribute bag.
export const placements = {
  opening: { scope: ["opening", "both"], insert: sides },
  boundary: { type: ["wall", "open", "stair", "shaft", "void"] },
  roof: { type: ["flat", "shed", "gable", "hip"], cover: ["partial"] },
  foundation: { type: ["pad", "strip", "mat"] },
  space: { stair: [...directions, "path"] },
} as const;

export function includesKey<T extends string>(choices: readonly T[], value: string): value is T {
  return choices.some(choice => choice === value);
}

export type JointScope = typeof projections[number];

export const ROW_FIELDS = {
  "boundary.line": { z: "level" },
  "bind opening": { width: "difference-x", bottom: "point-y", top: "point-y" },
  "bind ceiling": { height: "point-y" },
  "detail.use": { at: "point", angle: "degrees", mirror: ["x","y"] },
  attach: {
    at: "host-xyz|grid-point|contact-reference|grid-point-height|path-fraction-height|area-fraction-height", on: "reference", face: "reference", area: "reference",
    edge: directions, offset: "local-xy", to: "host-xy|grid-point", count: { integer: true, min: 2, max: 10000 },
    angle: "degrees", span: "positive", scope: projections,
  },
  "boundary.attach": {
    at: "fraction", span: "positive", scope: projections, room: "reference",
    area: "reference", edge: directions, corner: directions, roof: "reference", member: "reference",
  },
  "stair.attach": {
    at: ["step", "start", "end", "landing", "rail", "post", "side"],
    scope: projections, on: "label", side: sides,
  },
  flight: { width: "width-profile", risers: { integer: true, min: 2, max: 10000 } },
  landing: { z: "level" },
  construction: {
    waist: "positive", rail: "positive", post: "positive", wall: "positive",
    curb: "positive", clearance: "positive", side: [...sides, "both"],
  },
} as const;

type Row = keyof typeof ROW_FIELDS;
export const requiredFields = {
  "bind opening": ["width", "bottom", "top"],
  "bind ceiling": ["height"],
  attach: ["at"],
  "stair.attach": ["at"],
  flight: ["width", "risers"],
} as const satisfies { [R in Row]?: readonly (keyof typeof ROW_FIELDS[R])[] };

type IntegerRange = { integer: true; min: number; max: number };
type FieldValue<T> = T extends readonly string[] ? T[number]
  : T extends "positive" | "fraction" | IntegerRange ? number : string;
type Options<R extends Row> = {
  -readonly [K in keyof typeof ROW_FIELDS[R]]?: FieldValue<typeof ROW_FIELDS[R][K]>
};

type Mandatory<R extends Row> = R extends keyof typeof requiredFields ? typeof requiredFields[R][number] : never;
export type Fields<R extends Row> = Options<R> & Required<Pick<Options<R>, Mandatory<R> & keyof Options<R>>>;

// Check the field vocabulary and scalar domain here. Checks involving other
// fields, named points, levels or a resolved host stay with their consumer.
export function readFields<R extends Row>(
  row: R, tokens: string[], fail: (message: string) => never,
): Fields<R> {
  const rules: Record<string, string | readonly string[] | IntegerRange> = ROW_FIELDS[row];
  const values: Record<string, string | number> = {};
  for (const token of tokens) {
    const index = token.indexOf(":"), key = token.slice(0, index), raw = token.slice(index + 1);
    const invalid = () => fail(`Invalid or duplicate ${row} option ${token}`);
    if (index < 1 || !raw || !Object.hasOwn(rules, key) || Object.hasOwn(values, key)) invalid();
    const rule = rules[key]!;
    const numeric = /^-?\d+(\.\d+)?$/.test(raw);
    if (typeof rule === "object" && "integer" in rule) {
      const n = Number(raw);
      if (!numeric || !Number.isSafeInteger(n) || n < rule.min || n > rule.max)
        fail(`Expected ${rule.min}..${rule.max} ${key} per ${row}`);
      values[key] = n;
    } else if (rule === "positive" || rule === "fraction") {
      const n = Number(raw);
      if (!numeric || !Number.isFinite(n) || (rule === "positive" ? n <= 0 : n < 0 || n > 1)) invalid();
      values[key] = n;
    } else {
      if (typeof rule !== "string" && !rule.includes(raw)) invalid();
      if (rule === "reference" ? numeric : raw.includes(":")) invalid();
      if (rule === "difference-x" && !/^\w+\.x-\w+\.x$/.test(raw)) invalid();
      if (rule === "point" && !/^[a-zA-Z_]\w*$/.test(raw)) invalid();
      if (rule === "degrees" && (!numeric || !Number.isFinite(Number(raw)))) invalid();
      if (rule === "point-y" && !/^\w+\.y$/.test(raw)) invalid();
      values[key] = raw;
    }
  }
  if (Object.hasOwn(requiredFields, row)) {
    for (const key of requiredFields[row as keyof typeof requiredFields])
      if (!Object.hasOwn(values, key)) fail(`Missing ${row} option ${key}`);
  }
  // Structural objects are written in declaration order, never token order.
  return Object.fromEntries(Object.keys(rules).filter(key => Object.hasOwn(values, key))
    .map(key => [key, values[key]])) as Fields<R>;
}

// A numeric triple identifies the host frame even if the level has a numeric name.
export function hostPoint(at:string, dimensions=3) {
  const parts=at.split(",");
  return parts.length===dimensions && parts.every(n=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(n) && Number.isFinite(+n));
}

// The parser and both placement passes must agree about the source of
// the level. An area station starts with a number, a grid pair with a line.
export function attachmentBasis(at:string) {
  const coords=at.split(",");
  if(coords.length===1) return "contact";
  if(coords.length===2) return hostPoint(coords[0]!,1)?"perimeter":"grid";
  if(hostPoint(at)) return "host";
  return at.startsWith("/")?"path":"level";
}

export function readAttachment<R extends "attach" | "boundary.attach" | "stair.attach">(
  row: R, args: string[], line: number, fail: (message: string) => never,
) {
  const [label, detail, ...tokens] = args;
  if (!label || !detail || !/^[\p{L}\p{N}_-]+$/u.test(label))
    return fail("Expected attach <label> <detail> [options]");
  const fields = readFields(row, tokens, reason => fail(`Invalid attachment option on ${label}: ${reason}`));
  return { label, detail, line, fields };
}
