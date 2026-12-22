// The conformance runner — the one koyu-aware piece of the suite.
//
// `conformance/` holds the definition of muro as input and expectation only; no case references a
// koyu function. This file is the thin layer that puts koyu forward as the implementation under
// test. Another implementation writes its own runner against the same directories, and the format
// contract is conformance/README.md — not this file.
//
// Three expectations, each on a frozen face:
//   canonical.json    byte-identical (the machine format promises bytes)
//   diagnostics.json  structurally equal, order included (the code/severity/provenance contract)
//   form.json         structurally equal (the derivation rules freeze the Form, not its spelling)
//
// `koyu validate` is deliberately out of scope: the validation surface is the one that grows, and a
// suite that grew with it would fail every other implementation each time a rule was added.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { derive } from "../src/core/derive.js";
import { renderDiff, semanticDiff } from "../src/core/diff.js";
import { SourceError, toCanonical } from "../src/core/model.js";
import { parseFile } from "../src/parse-file.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const CASES = join(root, "conformance", "cases");

interface About {
  pins: string[];
  why: string;
  /**
   * The case this one describes the same building as. **This is where muro differs from a schema** —
   * two different spellings collapse to one canonical form and one shape, and that collapse is the
   * claim. Naming the partner makes the pair explicit instead of leaving a reader to notice two
   * files that happen to expect the same bytes.
   *
   * **A single case can never pin an equivalence.** On its own it is a snapshot of whatever the
   * implementation does; only the pair says the two spellings mean one building.
   */
  sameBuildingAs?: string;
  /**
   * The case this one must **differ** from. Some rules are only pinned by a difference: the order of
   * `import` lines is the declaration of strength, so the same layers in another order are a
   * different building. A pair that came out equal would mean the order carried no meaning.
   */
  differentBuildingFrom?: string;
}

interface Case {
  name: string;
  dir: string;
  about: About;
  expects: {
    canonical?: string;
    diagnostics?: string;
    form?: string;
    parseError?: string;
    values?: string;
  };
}

/**
 * Resolves a [JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901) against a value.
 *
 * A whole `Form` runs past 300 lines even for two rooms, so pinning "a wall with no `t:` is 100mm
 * thick" with a full golden buries the claim. A pointer names the one place the rule shows up, and
 * the case stays readable. The pointer syntax is a standard, so another implementation does not have
 * to learn an invention of ours.
 */
function pointer(doc: unknown, ptr: string): unknown {
  if (ptr === "") return doc;
  assert.ok(ptr.startsWith("/"), `a JSON Pointer starts with "/": ${ptr}`);
  let cur: unknown = doc;
  for (const raw of ptr.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    assert.ok(cur !== null && typeof cur === "object", `${ptr}: the path runs out at ${key}`);
    cur = Array.isArray(cur) ? cur[Number(key)] : (cur as Record<string, unknown>)[key];
  }
  return cur;
}

function load(): Case[] {
  const out: Case[] = [];
  for (const name of readdirSync(CASES).sort()) {
    const dir = join(CASES, name);
    if (!statSync(dir).isDirectory()) continue;
    const aboutPath = join(dir, "about.json");
    assert.ok(existsSync(aboutPath), `${name}: about.json is missing — every case says what it pins`);
    const about = JSON.parse(readFileSync(aboutPath, "utf8")) as About;
    assert.ok(existsSync(join(dir, "main.muro")), `${name}: main.muro is missing — the entry name is fixed`);
    const read = (f: string): string | undefined => {
      const p = join(dir, "expected", f);
      return existsSync(p) ? readFileSync(p, "utf8") : undefined;
    };
    out.push({
      name,
      dir,
      about,
      expects: {
        canonical: read("canonical.json"),
        diagnostics: read("diagnostics.json"),
        form: read("form.json"),
        parseError: read("parse-error.txt"),
        values: read("values.json"),
      },
    });
  }
  return out;
}

/**
 * Provenance as a case can carry it: the basename only.
 *
 * The absolute path of a case differs per checkout, so an expectation holding one is not portable —
 * the suite would fail for anyone who cloned the repository elsewhere, which is the opposite of what
 * a conformance suite is for. `related` carries provenance too, so it is normalised the same way.
 */
const basename = (p: string): string => p.split("/").pop()!;

interface WithSource {
  file?: string;
  related?: Array<{ file?: string; [k: string]: unknown }>;
  [k: string]: unknown;
}

function portable(d: WithSource): WithSource {
  const { message: _message, ...rest } = d;
  return {
    ...rest,
    ...(rest.file !== undefined ? { file: basename(String(rest.file)) } : {}),
    ...(rest.related !== undefined
      ? {
          related: (rest.related as Array<{ file?: string }>).map((r) => ({
            ...r,
            ...(r.file !== undefined ? { file: basename(String(r.file)) } : {}),
          })),
        }
      : {}),
  };
}

const cases = load();

test("conformance: the suite is not empty (scaffolding so this file cannot pass in silence)", () => {
  assert.ok(cases.length >= 5, `too few cases: ${cases.length}`);
});

test("conformance: every case carries at least one expectation", () => {
  const bare = cases.filter((c) => Object.values(c.expects).every((v) => v === undefined));
  assert.deepEqual(bare.map((c) => c.name), [], "a case with no expectation tests nothing");
});

test("conformance: every case says which normative statement it pins", () => {
  const bad: string[] = [];
  for (const c of cases) {
    if (!Array.isArray(c.about.pins) || c.about.pins.length === 0) bad.push(`${c.name}: pins is empty`);
    if (typeof c.about.why !== "string" || c.about.why.trim() === "") bad.push(`${c.name}: why is empty`);
    for (const pin of c.about.pins ?? []) {
      const [page] = pin.split("#");
      if (!existsSync(join(root, page!))) bad.push(`${c.name}: pins a page that does not exist — ${page}`);
    }
  }
  assert.deepEqual(bad, [], `the ledger is broken:\n  ${bad.join("\n  ")}`);
});

for (const c of cases) {
  test(`conformance: ${c.name}`, () => {
    const entry = join(c.dir, "main.muro");

    if (c.expects.parseError !== undefined) {
      const want = c.expects.parseError.trim();
      assert.throws(
        () => parseFile(entry),
        (e: unknown) => {
          assert.ok(e instanceof SourceError, `${c.name}: an exception other than SourceError — ${String(e)}`);
          assert.ok(
            e.message.includes(want),
            `${c.name}: the message does not carry the expected text\n  want: ${want}\n  got : ${e.message}`,
          );
          return true;
        },
      );
      // A case that must not parse has nothing else to check — no model exists
      assert.equal(c.expects.canonical, undefined, `${c.name}: a parse-error case cannot also expect a canonical form`);
      assert.equal(c.expects.form, undefined, `${c.name}: a parse-error case cannot also expect a form`);
      assert.equal(c.expects.values, undefined, `${c.name}: a parse-error case cannot also expect values`);
      return;
    }

    const model = parseFile(entry);

    if (c.expects.canonical !== undefined) {
      // **Bytes.** The format promises them, so anything weaker is not this test.
      assert.equal(toCanonical(model), c.expects.canonical, `${c.name}: the canonical JSON differs byte for byte`);
    }

    if (c.expects.diagnostics !== undefined) {
      // **`message` is dropped and paths are reduced to basenames** (see `portable`). The contract
      // is the code, the severity and the provenance — not the wording, and not where the case
      // happens to sit on disk.
      const got = checkDiagnostics(model).map((d) => portable(d as unknown as WithSource));
      assert.deepEqual(got, JSON.parse(c.expects.diagnostics), `${c.name}: the diagnostics differ`);
    }

    if (c.expects.values !== undefined) {
      // Named places in the Form rather than the whole of it — the rule, not a snapshot
      const form = JSON.parse(JSON.stringify(derive(model)));
      for (const [ptr, want] of Object.entries(JSON.parse(c.expects.values) as Record<string, unknown>)) {
        assert.deepEqual(pointer(form, ptr), want, `${c.name}: ${ptr}`);
      }
    }

    if (c.expects.form !== undefined) {
      assert.deepEqual(
        JSON.parse(JSON.stringify(derive(model))),
        JSON.parse(c.expects.form),
        `${c.name}: the derived Form differs`,
      );
    }
  });
}

// ---- Self-consistency: a case named after a code pins that code ----

/**
 * BND08 is the one code a case may carry besides the one it is named for.
 *
 * **It fires on the absence of a declaration, not on one**, so a file that leaves any outer face
 * unnamed emits it — and a minimal case is exactly such a file. Requiring its absence would make
 * every fixture in the suite declare an exterior it has no opinion about, and the claim the case
 * exists to make would be buried under two lines of scenery. `diagnostic-bnd08` pins the code
 * itself; here it is scenery, and the gate's real job — that a case cannot silently pin the wrong
 * code — is untouched, because the named code must still be there.
 */
const INCIDENTAL = new Set(["BND08"]);

test("conformance: a case named diagnostic-<code> expects that code and nothing else", () => {
  // The expectations were generated by running the implementation, so without this a case could
  // silently pin the wrong code — the suite would be green and prove the opposite of its name.
  const bad: string[] = [];
  for (const c of cases) {
    const m = /^diagnostic-([a-z]{3}\d{2})$/.exec(c.name);
    if (!m) continue;
    const want = m[1]!.toUpperCase();
    assert.ok(c.expects.diagnostics !== undefined, `${c.name}: names a code but expects no diagnostics`);
    const got = [...new Set((JSON.parse(c.expects.diagnostics!) as Array<{ code: string }>).map((d) => d.code))].sort();
    const other = got.filter((code) => code !== want && !INCIDENTAL.has(code));
    if (!got.includes(want) || other.length > 0) bad.push(`${c.name}: expects [${got.join(", ")}]`);
  }
  assert.deepEqual(bad, [], `a case pins a code other than the one it is named for:\n  ${bad.join("\n  ")}`);
});

// ---- Equivalence: different spellings, one canonical form ----

test("conformance: every expected diagnostic carries its provenance (the two in the ledger aside)", () => {
  // 「母集団は書かれた宣言、出所は必ず持つ」— a diagnostic against something written must say where.
  // UID03 and VER01 are the declared exceptions: neither blames one written line.
  const NO_SOURCE = new Set(["UID03", "VER01"]);
  const bad: string[] = [];
  for (const c of cases) {
    if (c.expects.diagnostics === undefined) continue;
    for (const d of JSON.parse(c.expects.diagnostics) as Array<{ code: string; line?: number; file?: string }>) {
      if (NO_SOURCE.has(d.code)) continue;
      if (d.line === undefined) bad.push(`${c.name}: ${d.code} has no line`);
      if (d.file === undefined) bad.push(`${c.name}: ${d.code} has no file`);
    }
  }
  assert.deepEqual(bad, [], `a diagnostic with no provenance:\n  ${bad.join("\n  ")}`);
});

test("conformance: a case naming a partner describes the same building", () => {
  const byName = new Map(cases.map((c) => [c.name, c]));
  let checked = 0;
  for (const c of cases) {
    const partnerName = c.about.sameBuildingAs;
    if (partnerName === undefined) continue;
    const partner = byName.get(partnerName);
    assert.ok(partner, `${c.name}: sameBuildingAs names a case that does not exist — ${partnerName}`);
    assert.ok(
      c.expects.canonical !== undefined && partner.expects.canonical !== undefined,
      `${c.name} and ${partnerName}: both must expect a canonical form for the pairing to mean anything`,
    );
    assert.equal(
      c.expects.canonical,
      partner.expects.canonical,
      `${c.name} and ${partnerName} are declared equivalent, yet their expected canonical forms differ`,
    );
    // **And the shape too, when both carry one.** Byte-identical canonical forms with differing
    // shapes is exactly the break promise 1 forbids, so a pair that expects both must check both.
    if (c.expects.form !== undefined && partner.expects.form !== undefined) {
      assert.deepEqual(
        JSON.parse(c.expects.form),
        JSON.parse(partner.expects.form),
        `${c.name} and ${partnerName} are declared equivalent, yet their expected shapes differ`,
      );
    }
    // And the pairing is only worth writing if the two are spelled differently
    const spell = (x: Case) => readFileSync(join(x.dir, "main.muro"), "utf8");
    assert.notEqual(spell(c), spell(partner), `${c.name} and ${partnerName} are the same text — the pair proves nothing`);
    const left = parseFile(join(c.dir, "main.muro"));
    const right = parseFile(join(partner.dir, "main.muro"));
    assert.deepEqual(renderDiff(semanticDiff(left, right)), [], c.name);
    assert.deepEqual(renderDiff(semanticDiff(right, left)), [], partner.name);
    checked++;
  }
  assert.ok(checked >= 3, `too few equivalence pairs: ${checked}`);
});

test("conformance: a case naming a rival differs from it, on the same layers", () => {
  const byName = new Map(cases.map((c) => [c.name, c]));
  let checked = 0;
  for (const c of cases) {
    const rivalName = c.about.differentBuildingFrom;
    if (rivalName === undefined) continue;
    const rival = byName.get(rivalName);
    assert.ok(rival, `${c.name}: differentBuildingFrom names a case that does not exist — ${rivalName}`);
    assert.ok(
      c.expects.canonical !== undefined && rival.expects.canonical !== undefined,
      `${c.name} and ${rivalName}: both must expect a canonical form for the difference to mean anything`,
    );
    assert.notEqual(
      c.expects.canonical,
      rival.expects.canonical,
      `${c.name} and ${rivalName} are declared to differ, yet their expected canonical forms are identical`,
    );
    // **And the layers must be the same content**, or the difference proves nothing about ordering
    const layers = (x: Case) =>
      readdirSync(x.dir)
        .filter((f) => f.endsWith(".muro") && f !== "main.muro")
        .sort()
        .map((f) => readFileSync(join(x.dir, f), "utf8"))
        .join("\u0000");
    assert.equal(
      layers(c),
      layers(rival),
      `${c.name} and ${rivalName} must carry the same layers — only the order of the import lines may differ`,
    );
    checked++;
  }
  assert.ok(checked >= 1, "no case pins a rule by a difference");
});

// ---- The ledger: which normative statements are pinned ----

test("conformance: the ledger reports what it covers (a case that pins nothing new is still allowed)", () => {
  const byPage = new Map<string, string[]>();
  for (const c of cases) {
    for (const pin of c.about.pins) {
      const arr = byPage.get(pin) ?? [];
      arr.push(c.name);
      byPage.set(pin, arr);
    }
  }
  // Printed rather than asserted: coverage grows case by case, and a threshold here would either be
  // met trivially or block honest work. What must hold is that every pin resolves, which is above.
  const lines = [...byPage.entries()].sort().map(([pin, names]) => `  ${pin}\n      ${names.join(", ")}`);
  assert.ok(lines.length > 0, "no normative statement is pinned");
  console.log(`conformance covers ${byPage.size} normative statements with ${cases.length} cases:\n${lines.join("\n")}`);
});
