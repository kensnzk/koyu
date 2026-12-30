# Checklists for changes that ripple

## Writing a page

Use one English page per task. Give it a `title`, a matching H1 and
a `mode` of `tutorial`, `howto`, `reference` or `explanation`. State the
rule where it is defined. Link to it from examples and procedures.
Use relative links to published pages. Keep internal records out of the site.
Preserve anchors when shortening headings. Use a short related-links
line for navigation instead of a separate section.

Give repeated headings explicit, distinct IDs when linking to them.
Automatic IDs are numbered in page order and can change after an edit.
Before a group of `muro-part` fragments, link to
`[a complete example](relative/path.muro)`. The inventory uses the most
recent such link in the prose. Repeat the link when the input changes.

Tag every code fence. Use `muro` for complete valid files, `muro-part`
for fragments or layers requiring imports, `muro-bad` for errors and
`muro-warn` for warnings. The `muro-fail` and `muro-caution` cases must
pass structural checks and produce the indicated validation result.
Use `ts` for runnable TypeScript, `json` for complete JSON, `json-part`
for excerpts, `sh` for commands and `text` for output or sketches.
Use `yaml` and `markdown` for their respective source formats.
Keep each command and its observed result in consecutive fences.

## Updating the published documentation

Review the full change before opening a pull request.

- [ ] Identify the affected input, default, derived result, error or output field. Update the relevant page under `docs/reference/` with the behavior and its conditions. Distinguish the building, drawing and serialized format versions.
- [ ] Search for the declaration, operation, diagnostic and former restriction. Check the tutorial, examples, glossary, procedures, CLI, API, MCP and skills. Link each use to the page that defines the rule.
- [ ] Run an accepted case and a boundary case. Compare the example, diagram, serialized values, warnings and exit status with the results. Label excerpts and state any omitted fields.
- [ ] Read the affected section on its own. Check that a reader can identify the subject, applicable versions, required inputs, exceptions and observable result. Link the full example and preserve existing anchors.
- [ ] Run `npm run gate:docs:changes`, `npm run gate:docs`, `npm run gate:schema` and the relevant tests. Include the reference links and evidence in the pull request.

### What CI verifies

`npm run gate:docs:changes` compares the working tree with the common
ancestor of `HEAD` and `origin/main`. Pass an explicit revision with
`npm run gate:docs:changes -- <base>` to reproduce a pull request or a
push to main. The [area mapping](../scripts/documentation-changes.ts)
requires a reference change for each affected source area. Removing a
page, changing whitespace, or editing a checklist or decision alone
does not count. A change to the implementation version constant alone
uses the release checks.

The [declaration comparison](../scripts/documentation-contracts.ts) checks the owning command page, tool section, diagnostic, attribute row, version page or public root export. Review the additional occurrences it prints in published pages and skills. Shared helpers and changes outside those declarations still need a reader. The reference table and runtime tests independently check the accepted argument names.

- [ ] Run `npm run gate:docs:examples` after `npm ci`. The package is installed offline in a temporary project. Check the CLI channels, status and files, the TypeScript calls and the regenerated diagrams. For an intended change, run `node scripts/documentation-figures.mjs --write` and inspect the positions, dimensions, openings and stair runs before keeping the result.
- [ ] Run `npm run docs:inventory -- --out=out/documentation`. Read `pages.tsv` and `sections.tsv` for scope, `operations.tsv` for mentions, `examples.tsv` for pairings and `review.tsv` for manual checks. Navigation establishes reachability only. A quoted line can still require a check of its interpretation.
- [ ] Review new words and identifiers in `terms.tsv` against their source pages. List equivalent phrases used in the documentation under `Term` and abbreviations or translations under `Other names`. Separate names with a comma and a space. Keep different meanings separate. Check that each spelling finds the intended section.
- [ ] Reproduce a new command without a shell and record its exact arguments, exit code and output stream in `test/fixtures/documentation-cli.tsv`. Provide a local fixture in `scripts/documentation-commands.mjs`. For a new or changed manual block, review its input, reason and owner. Review executable TypeScript before running it. Only then use `npm run docs:inventory -- --record` and inspect the changed fingerprints in `test/fixtures/documentation-review.tsv`. A fingerprint records review scope, never correctness.
- [ ] Verify version-only edits against `koyu --version`, MCP server identity and documentation results, and the VER06 message. Check both the installed processor and its supported language versions.
- [ ] Preserve the section anchor when editing a heading. Link to any rule or exception a reader needs from another section. After `npm run gate:docs:examples` and `npm run build --prefix website`, run `node website/scripts/check-documentation.mjs` to compare the offline index with the rendered headings. Check the release version and source commit on the tagged checkout.
- [ ] For a refactor, include a new decision naming the affected area, changed test and reason on one line. For example, `Documentation unchanged (mcp) test/mcp.test.ts The same candidate still produces identical refusal fields and leaves every input byte intact.` CI requires a changed assertion in that test. Check the assertion against the actual code path, input and observable effect. Reject unrelated evidence. Changes to the schema dictionary require a reference edit even with a decision.
- [ ] Review the VS Code adapter against `reference/cli/editor.md`, the Python exporter against `why/ifc4-coverage.md` and changed examples against their own pages. Where there is no example page, review the reported mentions. Generated grammar uses the schema and grammar tests. Skills use the example, packaging and subject-boundary tests. Review the restated conditions in each skill against the relevant reference. A change to instructions alone need not change a language rule.

---

## Raising the language version

**The source is `MURO_SUPPORT` in `src/core/model.ts`, and cutting a version is adding a row
to it.** `SUPPORTED_LANGUAGE_VERSIONS` and `DEFAULT_LANGUAGE_VERSION` are derived from that
ledger, so **the newest version cannot move without a row** — that half of the job is now
true by construction rather than by discipline. Everything below is downstream of the row.

A row names the koyu version the language version ships in, so **the release bump and the
language bump are one change**. Adding the row without raising `package.json` fails three
gates at once (the ledger check, `package.json`'s `muro` field, and the examples), which is
the point: there is no half-cut state that stays green.

### Held by machine — do not hand-check

| What | Which gate |
|---|---|
| **The row in `MURO_SUPPORT` naming the koyu version the new muro ships in** | `test/release.test.ts` |
| **The word a version line is written with, in every muro block in `docs/` and `skills/`** | `test/restatements.test.ts` |
| **A count written beside the diagnostics or the rules** | `test/restatements.test.ts` |
| **`package.json`'s `muro` field** (`reads` / `newest` / `undeclared`) | `test/release.test.ts` |
| Every version list, count and stated default in `docs/` and `skills/` | `test/restatements.test.ts` |
| Every muro example in `skills/` and `docs/reference/muro/` declares the newest version | `test/restatements.test.ts` |
| `docs/reference/muro/version.md` lists the versions in order and names the default | `test/release.test.ts` |
| Every `.muro` under `examples/` that declares a version declares the newest one | `test/release.test.ts` (walks — not a list) |
| The canonical JSON fixture still matches the implementation byte for byte | `test/release.test.ts` |
| Every ` ```muro ` block still composes and checks green | `test/guide.test.ts` |

Adding the row with nothing else changed turns several of those gates red at once. Work down
the failures and the mechanical half of the bump is done.

**Two of them will point at the wrong constant unless you look.** `DEFAULT_LANGUAGE_VERSION` is
the *undeclared* reading, frozen; the newest version is `NEWEST_LANGUAGE_VERSION`. A check that
means "examples are written in the newest version" and reads the first one passes for as long
as the two agree, and blocks the bump on the day they stop.

### Not held — check these by hand

- **The version guards in `src/core/diagnose.ts`.** `olderThan(model.version, "1.1")`,
  `"1.0"`, `"0.5"` — three of them, each deciding what an older file loses. A new version does not
  move them by itself. Decide per guard whether the new version joins the branch, and expect a new
  `VER` code with its page and its worked example if the new version retires or introduces a word.
  **A cut can also decide not to gate at all** — the exterior wall of `1.4` is read at every
  version — but that is a decision to write down on `docs/reference/muro/version.md` and in
  `stability.md`, not a step to skip. `VER01` shows the shape of the other choice: it names the
  derived boundaries that would change meaning, and it had to learn to ignore the exterior ones.
- **Prose that says which version a word arrived in.** Nothing machine-readable maps a word to the
  version that introduced it, so `version.md` claimed the composition words arrived in `1.1` when
  `VER04` is about `1.0` words — with its own pasted output saying so four lines below. Read the
  `VER` sections whole.
- **`conformance/cases/`.** Most declare the version current when they were written, and a few
  deliberately declare an old one to pin version-gated behaviour. **Do not bulk-bump.** A
  conformance case is a pinned expectation, not an example, and the old ones are the point —
  after the 1.2 cut the cases still spelled `koyu 1.1` are the standing proof that the old
  spelling still reads.
- **`eval/fixtures/`.** Carries version lines and no gate reads them.
- [ ] Compare saved data, geometry and reference identity separately on old and new inputs.
- **Anything vendored downstream.** A product that embeds a copy of the skill or the reference
  holds its own version list, and this repository cannot see it. Last time the downstream copy was
  the only correct one; that is luck, not a system.
- **Downstream that *writes* a version line.** A stale reader is a nuisance; a stale writer keeps
  minting files in the old spelling, so the migration never converges. Three generators and one
  prompt that teaches a model the notation are named in the project issues; none is visible from
  here.

---

## Raising the koyu version

### Held by machine

| What | Which gate |
|---|---|
| `package.json`, `package-lock.json`, `CITATION.cff` and `KOYU_VERSION` agree | `test/release.test.ts` |
| The row in `MURO_SUPPORT` naming the release a language version ships in | `test/release.test.ts` |
| CLI version, MCP server information and the diagnostic that prints the current version | `npm run gate:docs:examples` |

### Not held

- **Creating the release.** Merging does not publish. The tag `v<version>` is made by hand after
  the merge, and `publish.yml` only consumes it (AGENTS.md, *How a change ships*).

---

## Changing a rule of derivation

The shape moves for every building the rule reaches, so every pinned shape moves with it — and
**the canonical form does not move at all**, because no source is read differently. That pair,
the Form column moving while the canonical column stands still, is the signature to check the
change by; anything else means something was changed that was not meant to be.

### Held by machine

| What | Which gate |
|---|---|
| The `Form` golden of the sampled examples | `test/derive.test.ts` |
| The `Form` hash of every bundled entry, against the canonical hash beside it | `test/fingerprints.test.ts` |
| The whole `Form` of every conformance case that pins one | `test/conformance.test.ts` |
| That the drawing side did not grow a rule of its own to compensate | `test/draw.test.ts` |

### Not held

- **`docs/img/`.** The drawings are generated output kept as files, and nothing regenerates them or
  compares them with what the processor now produces. Regenerate every one the rule reaches
  (`npx tsx src/cli.ts plan <entry> -l <level> -o docs/img/<name>.svg`, default scale and cut) —
  three of them are not plain examples: `start-05-L2-sealed` is `examples/steps/05` with the
  upstairs door taken out, and the two `start-index-*` are the snippets written on `docs/index.md`.
  Regenerating **all** of them and diffing is also the cheapest measurement of a change's reach: on
  the `1.4` exterior cut only five of twenty-nine moved, which said more than any assertion that it
  was contained.
  **Check the mapping rather than assuming it**: regenerate beside the committed file and diff, so
  a name whose source you guessed wrong shows up as a whole-file difference instead of landing
  silently. `house-section-X2+900` and `house-elevation-S` come from `koyu section` and
  `koyu elevation` on `examples/house/main.muro`.
- **The IFC export.** It builds a wall from the segment on its own toolchain, so a rule that
  changes bodies does not reach it and its agreement test keeps passing either way.
- **Downstream viewers.** They derive their own shape from the same rules and this repository
  cannot see them.

---

## Adding or retiring a diagnostic code

### Held by machine

| What | Which gate |
|---|---|
| Every code in `DIAGNOSTIC_CODES` has a heading under `docs/reference/diagnostics/` | `test/docs-ledger.test.ts` |
| A retired code is not explained as a live one | `test/docs-ledger.test.ts` |
| Each family page carries an example producing exactly its own code | `test/guide.test.ts` |
| A code named in a skill is a live code | `test/restatements.test.ts` |

### Not held

- **The severity in prose.** The gate checks the code has a heading, not that the page says the
  same severity the ledger does.
- **`docs/howto/by-symptom.md`.** Reaching a code from a symptom is prose, and a new code is
  reachable only if someone adds the row.

---

## Adding or removing a CLI subcommand, an MCP tool, or a public export

### Held by machine

| What | Which gate |
|---|---|
| Every subcommand has a page under `docs/reference/cli/` | `test/docs-ledger.test.ts` |
| Every MCP tool has a heading under `docs/reference/mcp/` | `test/docs-ledger.test.ts` |
| Every name exported from `src/index.ts` appears in `docs/reference/api/` | `test/docs-ledger.test.ts` |
| Every CLI invocation shown in the documentation names a real subcommand | `test/guide.test.ts` |
| A retired spelling is not still being taught | `test/restatements.test.ts` |

### Not held

- **`AGENTS.md`'s own lists.** It names the subcommands in prose, and no test
  reads `AGENTS.md`.
- **The usage lines in `src/cli.ts`** against the pages, beyond the subcommand's name existing.
- **A removed name is only retired when the old spelling is gone.** Add it to `RETIRED_SPELLINGS`
  in `test/restatements.test.ts` so prose cannot go on teaching it.

---

## Checking model changes

Run `npm run gate:core` first. Extend `test/core-meaning.test.ts` when
the schema gains a record, a variable root field or an attribute owner.
Each new field within a record also needs an edit that exercises it.
The edit inventory checks record names, root keys and attribute owners.
The schema suite separately checks that each canonical field occurs in
a valid example. Presence alone does not check the result of an edit.

- Compare two accepted sources differing in one fact. Check the expected
  value in both canonical documents and the changed record, field and
  values in both diff directions. Include a simultaneous sibling edit for
  nested collections.
- Preserve declaration order where it carries meaning. For independent
  declarations, reorder equal footprints and vary attribute order. Check
  bytes, identity, form and the absence of differences.
- For a geometry edit, check actual positions and affected views. For
  carried metadata, require a visible edit even if solids stay fixed.
- Keep an explicit test for each case where different canonical bytes
  describe the same effective model. Check CLI exit codes and the MCP
  response when the comparison or serialization surface changes.
- Reproduce a failure before fixing it. Inspect any byte change against
  the published order before accepting a new expectation.

## Changing the schema dictionary

Run `npm run schema:update` after changing a declaration, closed row,
attribute, host permission, view, sheet field or canonical record. Inspect
`src/schema.json` and the editor diff. Keep syntax with the same meaning
under the same spelling. Document retained aliases and preserve their
accepted inputs. Extend the extraction and its tests for new dispatch or
serialization patterns. The generator reads TypeScript and never edits
the reference tables.

Update the relevant tables under `docs/reference/` and any examples,
skills and conformance cases affected. Use `npm run gate:schema` for the
same read-only comparison as CI. It checks owner and tier, editor words,
joint permissions and the published canonical key tables. Domain rules
such as conflicting geometry still need positive and negative cases.

Assign each new owner and key in [the acceptance field list](../test/acceptance/fields.txt).
Add an expected observation and its named test to the
[acceptance checklist](../test/acceptance/README.md). Confirm an independently
calculated value or a specific diagnostic for the new input. Run
`npm run gate:quality` to check all observations together. Assign every test
file to one responsibility. Each named observation must pass exactly once
in its assigned suite. Missing, skipped, pending or failed tests block a pass.

## Changing the attribute ledger

### Held by machine

| What | Which gate |
|---|---|
| Every attribute key written in a muro block anywhere in `docs/` or `skills/` is in `ATTR_LEDGER` | `test/restatements.test.ts` |
| The editor grammar matches the implementation and the ledger | `test/grammar.test.ts` |
| The complete owner, key and tier tables match the processor | `test/schema-dictionary.test.ts` |

### Manual review

Check the meaning, defaults and version limits in prose. Retire an existing
key explicitly when the newer language disallows it.

### Retiring a key

**The row stays.** `checkAttrValues` reads `attrSpec` and never sees `model.version`, so deleting a
row makes the key unknown at *every* version at once — a file declaring an older version starts
failing `ATT03` for a word that version legitimately has. Mark it `retired: { after, instead }`
instead, and let `VER07` stop it from the version after `after`.

**The guard runs the other way round from the three in `checkLanguageVersion`.** They ask
`olderThan(model.version, X)`, with the file's version on the left. A retirement asks
`olderThan(spec.retired.after, model.version)`, with the ledger's version on the left. Written the
familiar way it fires on every file that is not exactly the retiring version.

**`retired.after` must be a version the ledger knows.** `olderThan` compares by index, and
`indexOf` returns `-1` for a version it has never heard of, which makes the guard true everywhere.
`test/vocabulary.test.ts` holds this.

**Two conformance cases, not one.** The case that proves the new error is the easy half. The two
that matter are the ones that prove the *old* reading survives — one file declaring the last
version that may write the key, and one declaring no version at all. Both write the retired key and
both must stay green forever. They are the cases that go red if someone later deletes the row.

**Not held anywhere:** whether the value the key held has somewhere to go. Say it in the diagnostic
(`instead`), not only in the documentation — the message is what the author reads.

---

## Adding an example, or a skill

### Held by machine

| What | Which gate |
|---|---|
| Every `.muro` under `examples/` composes, checks `--strict`, and answers nine architectural questions | `npm run gate:examples` (walks) |
| Every muro block in a skill is held to what its fence tag claims | `test/guide.test.ts` |
| The version line of every example entry file | `test/release.test.ts` (walks) |

### Not held

- **`npm run check:examples` names its twelve files by hand.** `gate:examples` walks `examples/`,
  so a new example there is still checked — but the two files under
  `skills/koyu-author/examples/` are in that hand-written list and nowhere else. A third one added
  beside them is checked by nothing.
- **Whether a skill helps.** `eval/` runs six tasks, five of them revisions of an existing
  description, and does not know `skills/` exists.

---

## When you add a gate

Two rules, both learned the hard way on this page's own subject.

**Watch it fail first.** A gate that has never been red is a gate you have not tested. The
restatement checks were written against twelve real drifts and every one was read before it was
fixed — one of them, a pasted `VER04` message, turned out to be correct and the prose beside it
wrong.

**Narrow beats thorough.** An early draft of the version-count check read "Three" in
`stability.md` and "two" in `three-domains.md` as counts of accepted versions; both count kinds of
version line. A gate that cries wolf gets switched off, and then it holds nothing at all.
