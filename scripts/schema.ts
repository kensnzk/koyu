import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { ATTR_LEDGER, CARRY_NAMESPACE } from "../src/core/vocabulary.js";
import { canonicalFrame, CANONICAL_FORMAT, NEWEST_LANGUAGE_VERSION } from "../src/core/model.js";
import { openingProjection, standaloneDetail } from "../src/core/detail.js";
import { JOINT_FIELDS } from "../src/core/joint-fields.js";
import { placements, requiredFields, ROW_FIELDS } from "../src/core/row-fields.js";
import {
  backgroundPage, choices, cropAliases, cropRules, drawingAdditions, drawingVersion, previousDrawingVersion, frameFields, languages, legacyDrawingVersion,
  revisionKeys, scheduleFields, sharedOptions, titles, viewOptions,
} from "../src/draw/view-fields.js";

// Read dispatch and serialized record names from TypeScript. Comments, string
// examples, nested switches and indentation must not affect the dictionary.
function source(path: string) {
  return ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
}
function visit(node: ts.Node, fn: (node: ts.Node) => void) {
  fn(node);
  ts.forEachChild(node, n => visit(n, fn));
}
const sorted = (words: Iterable<string>) => [...new Set(words)].sort();
function comparisons(node: ts.Node, name: string) {
  const words: string[] = [];
  visit(node, n => {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
        ts.isIdentifier(n.left) && n.left.text === name && ts.isStringLiteral(n.right)) words.push(n.right.text);
  });
  return sorted(words);
}
function cases(root: ts.Node, selector: string) {
  const words: string[] = [];
  visit(root, n => {
    if (ts.isSwitchStatement(n) && n.expression.getText() === selector)
      for (const c of n.caseBlock.clauses) if (ts.isCaseClause(c) && ts.isStringLiteral(c.expression))
        words.push(c.expression.text);
  });
  if (!words.length) throw Error("Missing switch on " + selector);
  return sorted(words);
}

function recordKeys(value: ts.Expression): string[] {
  if (ts.isParenthesizedExpression(value)) return recordKeys(value.expression);
  if (ts.isConditionalExpression(value)) return [...recordKeys(value.whenTrue), ...recordKeys(value.whenFalse)];
  if (!ts.isObjectLiteralExpression(value)) throw Error("Unregistered record spread " + value.getText());
  return value.properties.flatMap(p => {
    if (ts.isSpreadAssignment(p)) return recordKeys(p.expression);
    if (!p.name || ts.isComputedPropertyName(p.name)) throw Error("Missing static field name " + p.getText());
    return [p.name.getText()];
  });
}

// Inspect the returned objects before their public Record<string, unknown>
// annotation erases optional fields. This also follows rest/spread omissions
// such as removing the source line from stair parts and attached details.
function canonical() {
  const file = "src/core/model.ts";
  const program = ts.createProgram([file], {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, types: [], strict: true, noEmit: true,
  });
  const checker = program.getTypeChecker();
  const model = program.getSourceFile(file)!;
  const typeOf = (node: ts.Node) => checker.getTypeAtLocation(node);
  const variants = (t: ts.Type) => t.isUnion() ? t.types : [t];
  function keys(...types: ts.Type[]) {
    const names = sorted(types.flatMap(t => variants(t).flatMap(v => v.getProperties().map(s => s.name))));
    if (!names.length) throw Error("No canonical fields in " + types.map(t => checker.typeToString(t)));
    return names;
  }
  function field(t: ts.Type, name: string) {
    const sym = t.getProperty(name);
    if (!sym) throw Error("Missing canonical field " + name);
    return checker.getTypeOfSymbol(sym).getNonNullableType();
  }
  function rows(t: ts.Type, name: string) {
    const item = variants(field(t, name)).find(v => checker.isArrayType(v))?.getNumberIndexType();
    if (!item) throw Error("Missing canonical list " + name);
    return item;
  }
  const entries = new Map<string, ts.Type>();
  const members: ts.Type[] = [];
  let root: string[] = [];
  let profiles: string[] = [];
  for (const fn of model.statements) {
    if (!ts.isFunctionDeclaration(fn) || !fn.name || !fn.body) continue;
    const name = fn.name.text;
    if (name === "toCanonical") visit(fn.body, n => {
      if (ts.isVariableDeclaration(n) && n.name.getText() === "doc" && n.initializer) {
        root = recordKeys(n.initializer);
        entries.set("root", typeOf(n.initializer));
      }
      if (ts.isCallExpression(n) && ["assets.set", "zones.set"].includes(n.expression.getText()))
        entries.set(n.expression.getText().split(".")[0]!, typeOf(n.arguments[1]!));
    });
    if (name === "canonicalMemberDefinition") visit(fn.body, n => {
      if (ts.isReturnStatement(n) && n.expression) members.push(...variants(typeOf(n.expression)));
    });
    if (!/^canonical\w+Entry$/.test(name)) continue;
    const ret = fn.body.statements.find(ts.isReturnStatement);
    if (!ret?.expression) throw Error("Missing canonical record in " + name);
    entries.set(name, typeOf(ret.expression));
    if (name === "canonicalSpaceEntry") visit(ret.expression, n => {
      if (ts.isPropertyAssignment(n) && n.name.getText() === "profiles") visit(n.initializer, item => {
        if (ts.isArrayLiteralExpression(item) && item.elements.every(ts.isStringLiteral))
          profiles = item.elements.filter(ts.isStringLiteral).map(el => el.text);
      });
    });
  }
  function entry(name: string) {
    const t = entries.get(name);
    if (!t) throw Error("Missing canonical entry " + name);
    return t;
  }
  const doc = entry("root"), space = entry("canonicalSpaceEntry"), boundary = entry("canonicalBoundaryEntry");
  const columns = rows(doc, "columns");
  const levels = checker.getTypeArguments(field(doc, "levels") as ts.TypeReference)[1];
  if (!profiles.length || !levels) throw Error("Missing profile or level record");
  const records: Record<string, string[]> = {
    root, levels: keys(levels), columns: keys(columns), spaces: keys(space), boundaries: keys(boundary),
    openings: keys(entry("canonicalOpeningEntry")), segs: keys(entry("canonicalSegEntry")),
  };
  const stair = field(space, "stair"), parts = variants(rows(stair, "parts"));
  const flight = parts.find(t => t.getProperty("risers"));
  const roof = members.find(t => t.getProperty("faces"));
  const path = members.find(t => t.getProperty("steps"));
  if (!flight || !roof || !path) throw Error("Missing flight, roof or path record");
  // A rotated grid uses its two axis letters as field names.
  const frame = canonicalFrame({
    name: "AB", at: "X1,Y1", angle: 0, origin: { x: 0, y: 0 }, line: 1,
    basis: [{ x: 1, y: 0 }, { x: 0, y: 1 }], coords: [[0, 1], [0, 1]], names: [["1", "2"], ["1", "2"]],
  });
  const nested: Record<string, string[]> = {
    frames: sorted(Object.keys(frame).map(k => k.replace(/[AB]$/, "{axis}"))),
    origin: keys(field(doc, "origin")), grid: keys(field(doc, "grid")),
    zones: keys(entry("zones")), assets: keys(entry("assets")), "columns.sections": keys(rows(columns, "sections")),
    beams: keys(...members.filter(t => t.getProperty("from") && !t.getProperty("t"))),
    foundations: keys(...members.filter(t => t.getProperty("t"))),
    roofs: keys(roof), "roofs.trim": keys(field(roof, "trim")), "roofs.lining": keys(field(roof, "lining")),
    paths: keys(path), "paths.steps": keys(rows(path, "steps")),
    placements: keys(...members.filter(t => t.getProperty("detail") && t.getProperty("at"))),
    details: keys(...members.filter(t => t.getProperty("rows"))),
    "spaces.areas": keys(rows(space, "areas")), "spaces.profiles": profiles,
    "boundaries.attachments": keys(rows(boundary, "attachments")),
    "openings.requested": [...openingProjection.dimensions].sort(),
    "spaces.stair": keys(stair), "stair.build": keys(field(stair, "build")),
    "stair.attachments": keys(rows(stair, "attachments")),
    flight: keys(flight), "flight.width": keys(rows(flight, "width")),
    landing: keys(...parts.filter(t => t !== flight)),
  };
  return { format: CANONICAL_FORMAT, records, nested };
}

export function dictionary() {
  const parse = source("src/core/parse.ts");
  let child: string[] = [];
  visit(parse, n => {
    if (ts.isIfStatement(n) && n.expression.getText() === "indented") child = comparisons(n.thenStatement, "head");
  });
  if (!child.length) throw Error("Missing indented dispatch");
  const attributes = Object.fromEntries(Object.entries(ATTR_LEDGER).filter(([owner]) => !Object.hasOwn(ROW_FIELDS, owner)).map(([owner, attrs]) => [
    owner, Object.fromEntries(Object.entries(attrs).map(([key, spec]) => [
      key, Object.keys(spec).length === 1 ? spec.tier : spec,
    ])),
  ]));
  return {
    muro: {
      version: NEWEST_LANGUAGE_VERSION, declarations: cases(parse, "head"),
      children: child.filter(k => /^[a-z]/.test(k)), edits: child.filter(k => !/^[a-z]/.test(k)),
      pathOperators: cases(source("src/core/chain.ts"), "tokens[i]"),
      openingProjection, standaloneDetail,
      marks: comparisons(source("src/core/detail.ts"), "kind"),
      namespace: CARRY_NAMESPACE.source,
    },
    attributes, placements, rows: ROW_FIELDS, requiredFields, joints: JOINT_FIELDS,
    drawing: {
      version: drawingVersion, previousVersion: previousDrawingVersion, legacyVersion: legacyDrawingVersion,
      additions: drawingAdditions, languages,
      commands: comparisons(source("src/drawing-file.ts"), "command"),
      sharedOptions, views: viewOptions, cropAliases, cropRules, backgroundPage, choices, titles, revisionKeys, frameFields, scheduleFields,
    },
    canonical: canonical(),
  };
}

export const schemaPath = "src/schema.json";
export const editorPath = "editors/vscode/syntaxes/koyu.tmLanguage.json";
type Dictionary = ReturnType<typeof dictionary>;

export function serialize(d: Dictionary) {
  // Keep one line per owner so that changes to unrelated rows stay out of a diff.
  const entries = Object.entries(d).map(([name, section]) => {
    const rows = Object.entries(section).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    return `  "${name}": {\n${rows.join(",\n")}\n  }`;
  });
  return "{\n" + entries.join(",\n") + "\n}\n";
}
export function drawingKeywords(d: Dictionary) {
  return sorted([...d.drawing.commands, ...Object.keys(d.drawing.views), ...Object.keys(d.drawing.cropAliases)]);
}

function refreshEditor(d: Dictionary) {
  let grammar = readFileSync(editorPath, "utf8");
  const names = Object.values(ATTR_LEDGER).flatMap(fields =>
    Object.keys(fields).filter(key => fields[key]!.tier !== "carry"));
  for (const [rule, keys] of Object.entries({
    "attr-ledger": sorted(names), "keyword-child": d.muro.children,
    "keyword-directive": d.muro.declarations, "keyword-drawing": drawingKeywords(d),
  })) {
    const start = grammar.indexOf('"' + rule + '": {');
    const index = grammar.indexOf('"match":', start);
    if (start < 0 || index < 0) throw Error("Missing editor rule " + rule);
    const choices = [...keys].sort((a, b) => b.length - a.length).join("|");
    grammar = grammar.slice(0, index) + grammar.slice(index).replace(/\([A-Za-z][A-Za-z0-9|-]*\)/, "(" + choices + ")");
  }
  writeFileSync(editorPath, grammar);
}

if (process.argv.includes("--write")) {
  const data = dictionary();
  writeFileSync(schemaPath, serialize(data));
  refreshEditor(data);
}
