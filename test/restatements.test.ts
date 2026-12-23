// Every restatement of a machine-sourced ledger agrees with its source.
//
// docs/ and skills/ both restate facts that src/ owns — the accepted language
// versions, the diagnostic codes, the names of the validation rules. A
// restatement is a copy, and a copy drifts. The accepted-version list in
// skills/koyu-author/REFERENCE.md stayed at 1.0 across a whole language
// release while SUPPORTED_LANGUAGE_VERSIONS had moved to 1.1, the same list
// pasted into docs/howto/embed-in-a-program.md went stale the same way, and
// the only correct copy in existence was one a downstream product had fixed
// for itself.
//
// AGENTS.md law 3b already forbids hand-writing a ledger that has a machine
// source, and test/docs-ledger.test.ts enforces that for the *shape* of the
// published tree — which headings have to exist. This file enforces the other
// half: that the values written into prose still equal the values in src/.
//
// Scope is the published, present-tense trees. docs/decisions, docs/log,
// docs/reviews and docs/notes are records — written once and never edited, so
// they are supposed to hold what was true when they were written.

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { DIAGNOSTIC_CODES } from "../src/core/diagnose.js";
import {
  DEFAULT_LANGUAGE_VERSION,
  isNewerVersion,
  LAST_KOYU_SPELLED_VERSION,
  NEWEST_LANGUAGE_VERSION,
  SUPPORTED_LANGUAGE_VERSIONS,
} from "../src/core/model.js";
import { SCHEMATIC_RULES } from "../src/validate/builtin/index.js";
import { ATTR_LEDGER } from "../src/core/vocabulary.js";
import { ROW_FIELDS } from "../src/core/row-fields.js";

/** Fences holding muro that is meant to be spelled correctly. */
const CHECKED_MURO_FENCES = new Set(["muro", "muro-part", "muro-warn", "muro-fail", "muro-caution"]);

const root = fileURLToPath(new URL("..", import.meta.url));

/** The trees that restate what src/ owns, and are rewritten in place. */
const GOVERNED = [
  join(root, "skills"),
  join(root, "docs", "reference"),
  join(root, "docs", "howto"),
  join(root, "docs", "start"),
  join(root, "docs", "why"),
  join(root, "docs", "examples"),
];

/**
 * The pages at the root restate the same ledgers and were read by nothing.
 * AGENTS.md names the current language version, the subcommands and the MCP
 * tools in its own prose; the READMEs open on a worked example.
 */
const GOVERNED_FILES = [
  join(root, "AGENTS.md"),
  join(root, "README.md"),
  join(root, "README.ja.md"),
];

interface Line {
  readonly where: string;
  readonly text: string;
}

interface Block extends Line {
  /** The fence's info string — "muro", "muro-part", "text", "ts", or "". */
  readonly fence: string;
}

function markdown(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) markdown(path, out);
    else if (entry.endsWith(".md")) out.push(path);
  }
  return out;
}

/**
 * Every line of the governed trees, tagged with where it came from.
 *
 * Line by line rather than whole-file: the separators these checks scan across
 * include whitespace, and over a whole file that would join unrelated numbers
 * on neighbouring lines into a run that was never written as one.
 */
function governedPaths(): string[] {
  return [...GOVERNED.flatMap((tree) => markdown(tree)), ...GOVERNED_FILES.filter((p) => existsSync(p))];
}

function governedLines(): Line[] {
  const lines: Line[] = [];
  for (const path of governedPaths()) {
    const where = relative(root, path);
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((text, i) => lines.push({ where: `${where}:${i + 1}`, text }));
  }
  return lines;
}

const LINES = governedLines();

/**
 * Each fenced block of the governed trees, joined back into one string.
 *
 * The per-line scan above cannot see a list that the terminal wrapped.
 * `console.log(SUPPORTED_LANGUAGE_VERSIONS)` prints six entries on one line
 * and seven across four, so the moment the ledger grew, the pasted output
 * that had just gone stale became invisible to a line-at-a-time check.
 * Inside a fence, joining is safe: a run of version-shaped tokens separated
 * by nothing but punctuation is a list, not two unrelated numbers that
 * happen to be neighbours.
 */
function governedBlocks(): Block[] {
  const blocks: Block[] = [];
  {
    for (const path of governedPaths()) {
      const where = relative(root, path);
      const lines = readFileSync(path, "utf8").split("\n");
      let start = -1;
      let fence = "";
      lines.forEach((text, i) => {
        if (!text.startsWith("```")) return;
        if (start < 0) {
          start = i;
          fence = text.slice(3).trim();
        } else {
          blocks.push({
            where: `${where}:${start + 1}`,
            fence,
            text: lines.slice(start + 1, i).join("\n"),
          });
          start = -1;
        }
      });
    }
  }
  return blocks;
}

const BLOCKS = governedBlocks();

/**
 * Three or more version-shaped tokens with nothing but separators between
 * them. Include a patch number when present.
 *
 * The separators have to cover how the docs actually write a list. Narrower
 * ones missed real drift: `**0.1 / 0.2 / …**` in diagnostics/ver.md and
 * `` `0.1`, `0.2`, … and `1.0` `` in muro/composition.md both went unseen
 * until backticks, slashes, asterisks and the word "and" were allowed
 * between the tokens.
 */
const VERSION_RUN = /\b\d+\.\d+(?:\.\d+)?\b(?:(?:[\s,'"`*/[\]]|\band\b|\bor\b)+\b\d+\.\d+(?:\.\d+)?\b){2,}/g;

test("a list of accepted language versions equals SUPPORTED_LANGUAGE_VERSIONS", () => {
  const expected = SUPPORTED_LANGUAGE_VERSIONS.join(" ");
  const seen = new Set<string>();
  for (const source of [...LINES, ...BLOCKS]) {
    for (const run of source.text.match(VERSION_RUN) ?? []) {
      // The ledger has to appear whole and in order somewhere in the run,
      // rather than being the whole run. A pasted output can legitimately
      // put something in front of it — `console.log(DEFAULT, SUPPORTED)`
      // prints the default version and then the list, and joining a fence
      // back together makes those one run.
      const written = (run.match(/\d+\.\d+(?:\.\d+)?/g) ?? []).join(" ");
      if (!written.includes(expected)) seen.add(`${source.where}: ${written}`);
    }
  }
  const wrong = [...seen].sort();
  assert.deepEqual(
    wrong,
    [],
    `a version list disagrees with SUPPORTED_LANGUAGE_VERSIONS (${expected}):\n  ${wrong.join("\n  ")}`,
  );
});

/**
 * A count of accepted versions must not be written next to the list. Law 3b forbids
 * hand-counting a ledger that has a machine source, even when the count is correct today.
 *
 * Deliberately narrow — it reads "N versions are accepted" and nothing else.
 * The docs count other things in the same words all over: "Two versions — of
 * the format and of the language", "Three version lines", "There are two
 * version lines". Those are kinds of version line, not entries in this
 * ledger, and a check that flags them cries wolf until someone switches it
 * off. Where a count is phrased some other way, the list on the same line is
 * what catches the drift.
 */
test("governed prose does not count the accepted language versions", () => {
  const found: string[] = [];
  for (const line of LINES) {
    for (const [hit] of line.text.matchAll(
      /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+versions?\s+(?:are|is)\s+accepted\b/gi,
    )) found.push(`${line.where}: ${hit}`);
  }
  assert.deepEqual(found, [], `write the accepted-version ledger instead of its size:\n  ${found.join("\n  ")}`);
});

/**
 * A sentence that names a version by role: the newest one, or the one a file is read under
 * when it declares none.
 *
 * **These were one check while the two values coincided, and splitting them was forced.** The
 * undeclared reading is frozen at 1.1 and the newest version moves, so a line saying "newest
 * 1.2" and a line saying "read as 1.1" are both right and disagree with each other. A single
 * check could only have been made to pass by weakening it until it held nothing.
 *
 * Narrowed to lines that also say "version" or "semantics", because the positional default
 * `at:0.5` is a different 0.5 entirely — docs-ledger's own comment records that trap.
 */
test("a version named by its role in prose agrees with the ledger", () => {
  const wrong: string[] = [];
  const roles = [
    { word: /\b(?:latest|newest)\b/i, expected: NEWEST_LANGUAGE_VERSION, name: "the newest version" },
    { word: /\bdefault\b|\bno version line\b|\bdeclares none\b/i, expected: DEFAULT_LANGUAGE_VERSION, name: "the undeclared reading" },
  ];
  for (const line of LINES) {
    if (!/\b(?:version|semantics)\b/i.test(line.text)) continue;
    for (const role of roles) {
      const m = role.word.exec(line.text);
      if (!m) continue;
      // The version this role claims is the one right after the word naming it. Kept short
      // on purpose: "not following the newest — ... the accepted versions are 0.1, ..." names
      // no version for the role, and a wide window would read the list as its claim.
      const after = line.text.slice(m.index);
      const v = /\b(\d+\.\d+(?:\.\d+)?)\b/.exec(after.slice(0, 45));
      if (v && v[1] !== role.expected) {
        wrong.push(`${line.where}: ${v[1]} claimed as ${role.name} (it is ${role.expected})`);
      }
    }
  }
  assert.deepEqual(
    wrong,
    [],
    `a version named by its role disagrees with the ledger:\n  ${wrong.join("\n  ")}`,
  );
});

/**
 * Law 9 — examples are written in the newest language version. Scoped to the
 * notation reference and the skills, because demonstrating an old version is
 * the whole job of the VER pages under reference/diagnostics.
 */
test("a muro example declares the newest language version", () => {
  const stale: string[] = [];
  let seen = 0;
  for (const block of BLOCKS) {
    if (!block.fence.startsWith("muro")) continue;
    if (!block.where.startsWith("skills/") && !block.where.startsWith("docs/reference/muro/")) {
      continue;
    }
    // **Both spellings.** A matcher that knows one of them goes blind at the release that
    // changes it: after the 1.2 cut this found nothing at all and passed on an empty set,
    // which is the same defect the release-file walk had and was fixed for.
    for (const [, word, written] of block.text.matchAll(/^(koyu|muro) (\d+\.\d+(?:\.\d+)?)\b/gm)) {
      seen++;
      if (written !== NEWEST_LANGUAGE_VERSION) stale.push(`${block.where}: ${word} ${written}`);
    }
  }
  // A floor, so that finding nothing is a failure rather than a pass. Vacuous green is how a
  // check stops holding anything without ever going red.
  assert.ok(seen >= 10, `only ${seen} version declarations found in the governed examples — the scan is broken`);
  assert.deepEqual(
    stale,
    [],
    `an example declares a superseded language version (the newest is ${NEWEST_LANGUAGE_VERSION}):\n  ${stale.join("\n  ")}`,
  );
});

/**
 * Every attribute key written in a muro block is in the ledger.
 *
 * This is the one check a fragment can be held to. `guide.test.ts` composes
 * and checks a ```muro block, but a ```muro-part cannot be parsed at all —
 * measured over the corpus, 133 of 191 throw, and the causes are what makes
 * them fragments: an undefined grid line, an undeclared level, an `import`,
 * an `over` whose base layer is elsewhere. Feeding them a synthetic preamble
 * makes it worse, because the fragment's own `grid` and `level` then collide
 * with it. So the fragments stay unparsed — but a misspelled attribute key is
 * lexical, needs no context, and `ATTR_LEDGER` is its machine source.
 *
 * ```muro-bad is excluded: showing a wrong spelling is its job — `nmae:`,
 * `undergound:`, `heigh:` all live there on purpose, demonstrating ATT03.
 */
test("every attribute key in a muro block is in ATTR_LEDGER", () => {
  const ledger = new Set<string>();
  for (const [owner, fields] of Object.entries(ATTR_LEDGER)) {
    if (!Object.hasOwn(ROW_FIELDS, owner)) for (const key of Object.keys(fields)) ledger.add(key);
  }
  const unknown: string[] = [];
  for (const block of BLOCKS) {
    if (!CHECKED_MURO_FENCES.has(block.fence)) continue;
    let parent = "";
    for (const raw of block.text.split("\n")) {
      // # starts a comment. A trailing one carries prose, and prose is
      // where the only false positive came from: "# default: out of scope".
      const code = raw.replace(/\s#.*$/, "");
      if (code.trimStart().startsWith("#")) continue;
      // Frame station-list fields are named by the two letters in that declaration.
      const families = /^\s*frame\s+([A-Z]{2})\b/.exec(code)?.[1];
      if (/^\S/.test(code)) parent = code.split(/\s+/)[0]!;
      const row = code.trimStart();
      // A detached fragment can omit its parent. With a parent, attach
      // can use only the options of the declared host.
      const candidates = Object.keys(ROW_FIELDS).filter(owner => {
        const [context, name] = owner.includes(".") ? owner.split(".") : ["", owner];
        return row.startsWith(name + " ") &&
          (!context || !parent || context === (parent === "space" ? "stair" : parent));
      });
      for (const token of row.split(/\s+/)) {
        const key = /^([a-zA-Z][a-zA-Z0-9_-]*):/.exec(token)?.[1];
        // A namespaced key is deliberately outside the ledger — that is the
        // boundary between "we have not looked at this" and "we looked".
        if (key === undefined || key.includes(".")) continue;
        if (families && key.length === 1 && families.includes(key)) continue;
        if (candidates.length ? candidates.some(owner => Object.hasOwn(ATTR_LEDGER[owner]!, key)) : ledger.has(key))
          continue;
        unknown.push(`${block.where} [${block.fence}]: ${key}:`);
      }
    }
  }
  assert.deepEqual(
    unknown,
    [],
    `attribute keys outside ATTR_LEDGER (namespace them, or they are ATT03):\n  ${unknown.join("\n  ")}`,
  );
});

/**
 * Skills name diagnostic codes in their error tables. A code that no longer
 * exists sends the reader looking for a page that is not there; a retired one
 * teaches a diagnostic that cannot fire. Both are caught by requiring the code
 * to be live. docs/ is excluded here because retired.md exists to name the
 * retired ones — docs-ledger.test.ts is what guards that tree.
 */
test("every diagnostic code named in a skill is a live code", () => {
  const live = new Set(Object.keys(DIAGNOSTIC_CODES));
  const unknown: string[] = [];
  for (const line of LINES) {
    if (!line.where.startsWith("skills/")) continue;
    for (const code of line.text.match(/\b[A-Z]{3}\d{2}\b/g) ?? []) {
      if (!live.has(code)) unknown.push(`${line.where}: ${code}`);
    }
  }
  assert.deepEqual(unknown, [], `diagnostic codes that do not exist:\n  ${unknown.join("\n  ")}`);
});

test("every validation rule id written down is a real rule", () => {
  const real = new Set(SCHEMATIC_RULES.map((rule) => rule.id));
  const unknown: string[] = [];
  for (const line of LINES) {
    for (const id of line.text.match(/\bkoyu\.schematic\.[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*/g) ??
      []) {
      if (!real.has(id)) unknown.push(`${line.where}: ${id}`);
    }
  }
  assert.deepEqual(unknown, [], `validation rule ids that do not exist:\n  ${unknown.join("\n  ")}`);
});

/**
 * Spellings the implementation dropped. A name that survives only in prose is
 * worse than no name: the reader cannot tell it is gone, and searching for it
 * in the source returns nothing.
 *
 * Same idea as the retired diagnostic codes in docs-ledger.test.ts — a removal
 * is not finished while the old spelling is still being taught.
 */
const RETIRED_SPELLINGS: readonly { readonly pattern: RegExp; readonly instead: string }[] = [
  {
    // The muro_ prefix is gone from src/ entirely. The site report is reached
    // as the `site` subcommand, the `site` MCP tool, or siteReport().
    pattern: /\bmuro_[a-z_]+/g,
    instead: "the `site` subcommand, the `site` MCP tool, or siteReport()",
  },
];

/**
 * A key the ledger has retired may not be taught as a live one.
 *
 * **The muro blocks are already held**: every block in the governed trees declares the newest
 * version and is composed and checked by `test/guide.test.ts`, so one writing a retired key stops
 * at VER07. Prose is what nothing held — and prose is what a generator reads when it copies an
 * attribute list out of a skill, which is how the retired key got written into buildings in the
 * first place.
 *
 * The pages that document the retirement have to spell it to document it, so they are named here.
 * **Nothing else may.**
 */
const RETIREMENT_IS_THE_SUBJECT: readonly string[] = [
  "docs/reference/diagnostics/ver.md", // the VER07 section, its reproduction and its pasted output
  "docs/reference/muro/space.md", // the ledger row saying the key is retired
  "docs/reference/muro/zone.md", // the same row on the other element
  "skills/koyu-revise/SKILL.md", // the worked example of repairing a file that carries one
];

test("a key the ledger retired is not taught as a live one", () => {
  const retired = new Set<string>();
  for (const keys of Object.values(ATTR_LEDGER)) {
    for (const [key, spec] of Object.entries(keys)) if (spec.retired) retired.add(key);
  }
  assert.ok(retired.size > 0, "the ledger holds no retired key — this scan proves nothing");

  const found: string[] = [];
  for (const line of LINES) {
    const where = line.where.split(":")[0]!;
    if (RETIREMENT_IS_THE_SUBJECT.includes(where)) continue;
    for (const key of retired) {
      // Not preceded by a dot or a word character, so `acme.use:` and `misuse:` do not match.
      if (new RegExp(`(^|[^.\\w-])${key}:`).test(line.text)) {
        found.push(`${line.where}: ${key}: is retired — write a namespaced key of your own`);
      }
    }
  }
  assert.deepEqual(found, [], `a retired key is still being taught:\n  ${found.join("\n  ")}`);
});

test("no retired spelling is still being taught", () => {
  const found: string[] = [];
  for (const line of LINES) {
    for (const { pattern, instead } of RETIRED_SPELLINGS) {
      for (const hit of line.text.match(pattern) ?? []) {
        found.push(`${line.where}: ${hit} — write ${instead}`);
      }
    }
  }
  assert.deepEqual(found, [], `retired spellings still written down:\n  ${found.join("\n  ")}`);
});

/**
 * The word a version line is written with belongs to the version it declares.
 *
 * **This is the rule the whole undertaking was about, held by machine rather than by prose.**
 * The version line is the only declaration that names the language, which is why it was the
 * one that carried the wrong name for six versions — nothing else had to have an opinion, so
 * nothing else could disagree out loud.
 */
test("a version declaration in the documentation is spelled with the word its version wants", () => {
  const wrong: string[] = [];
  for (const block of BLOCKS) {
    if (!CHECKED_MURO_FENCES.has(block.fence) && block.fence !== "muro-bad") continue;
    for (const [, word, version] of block.text.matchAll(/^(koyu|muro) (\d+\.\d+(?:\.\d+)?)$/gm)) {
      const wants = isNewerVersion(version!, LAST_KOYU_SPELLED_VERSION) ? "muro" : "koyu";
      if (word !== wants) wrong.push(`${block.where}: ${word} ${version} (${version} is declared \`${wants} ${version}\`)`);
    }
  }
  assert.deepEqual(wrong, [], `a version line uses the wrong word for its version:\n  ${wrong.join("\n  ")}`);
});

/** A changing ledger is named or linked, never hand-counted in present-tense prose. */
test("governed prose does not restate changing ledger sizes", () => {
  const number = "(?:[0-9]{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)";
  const inventory = new RegExp(
    `\\b${number}\\s+(?:[A-Z]{3}\\s+codes?|codes|diagnostics)\\b|\\b(?:[0-9]{1,3}|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\\s+(?:validation\\s+)?rules\\b|\\b${number}\\s+(?:MCP\\s+)?(?:tools|subcommands|public\\s+exports|exports|analyses)\\b|\\ball\\s+${number}\\s+(?:of\\s+them|come\\s+back)\\b|\\btools?\\b.*\\b${number}\\s+is\\s+the\\s+right\\s+number\\b|\\btools?[/\\w-]*\\b.*\\bnone\\s+of\\s+the\\s+${number}\\b`,
    "gi",
  );
  const found: string[] = [];
  for (const line of LINES) {
    if (/rules of composition|composition rules/i.test(line.text)) continue;
    const text = line.text.replace(/["'`][^"'`]*["'`]/g, "");
    for (const hit of text.match(inventory) ?? []) {
      // The six composition rules are the numbered clauses of a frozen language contract, not
      // the current population of a growing ledger.
      if (/^six rules$/i.test(hit)) continue;
      found.push(`${line.where}: ${hit}`);
    }
  }
  assert.deepEqual(found, [], `write the ledger link instead of its changing size:\n  ${found.join("\n  ")}`);
});

test("the symptom guide groups linked diagnostics by their actual severity",()=>{
  const guide=readFileSync(join(root,"docs/howto/by-symptom.md"),"utf8");
  for(const [heading,severity] of [["check stops with an error","error"],["check emits warnings only","warning"]] as const){
    const section=guide.split(/^## /m).find(s=>s.split("\n")[0]!.endsWith(heading));
    assert.ok(section,heading);
    const codes=[...section.matchAll(/\[([A-Z]{3}\d{2})\]\(/g)].map(m=>m[1]!);
    assert.ok(codes.length>0);
    for(const code of codes) assert.equal(DIAGNOSTIC_CODES[code as keyof typeof DIAGNOSTIC_CODES],severity,code);
  }
});
