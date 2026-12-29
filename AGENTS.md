# AGENTS.md — for agents working on koyu

**muro is the notation** written in `.muro` files; **koyu is the processor that reads it**, and the name of this undertaking. The two carry separate version lines ([docs/reference/stability.md](docs/reference/stability.md)). Space is the primary element, a wall is not a thing but the relation "the boundary between two spaces", and plans, areas and circulation are not written but derived.

This page is a **map and a body of law**, not a copy of the explanations. The same fact is never written twice — when in doubt, read the link rather than this page.

**The published documentation (`docs/`) is authoritative.** What is promised and what is not is in [docs/reference/scope.md](docs/reference/scope.md); the faces that freeze are in [docs/reference/stability.md](docs/reference/stability.md). If you change behaviour, fix those pages in the same change.

> **There is one canon.** There used to be two books — `spec/` (normative) and `guide/` (the book to learn from) — with "if they disagree, `spec/` is right". On 2026-07-28 the governance inverted and the published documentation became authoritative; on 2026-07-30 the two old books were folded away and deleted. **The norm exists only in `docs/`.**

**ADRs are not published.** They remain in the repository as history, but no page under `docs/` may reference them — an ADR records a decision at a point in time and is never edited afterwards, so the older it gets the further it drifts from what is currently true. `npm run gate:docs` enforces this by machine. Nor do we cite ADR numbers as grounds for a law (this page cites none) — citing one delivers stale context to the reader.

## Map of the files

| Place | Contents | Discipline when touching it |
|---|---|---|
| `src/core/` | **The frozen region** — `parse.ts` (composition) `model.ts` (the model, the version ledger `MURO_SUPPORT`, the canonical form) `vocabulary.ts` (the attribute ledger) `poly.ts` (the single slab of geometry) `section.ts` (the vertical cut) `tolerance.ts` `diagnose.ts` (diagnostics for structural consistency; `checkDiagnostics` is a sequence of clauses whose granularity is **one scan**) `derive.ts` (form) `graph.ts` `vertical.ts` (vertical circulation) `fabric.ts` (floors, ceilings, roofs) `bodies.ts` (solid enumeration) `storeys.ts` (fitted geometry) `wall-joins.ts` (junctions) `plenum.ts` (clearance) `joints.ts` (attached details) `light.ts` `site.ts` `diff.ts` | **It must be clean.** Zero runtime dependencies. If you change behaviour, fix the published documentation and the tests in the same change. |
| `src/validate/` | **The region that does not freeze** — the rule interface and the runner (`contracts.ts` `assessment.ts` `index.ts`). Returns `Finding { rule, level }`. | **It may be dirty.** Add to it freely, throw parts away freely. One condition only — it must never be confused with what core guarantees. |
| `src/validate/builtin/` | The rules koyu itself ships, as a **value** rather than a registration — `access.ts` `daylight.ts` `door-column-collisions.ts` `freeze.ts` `site.ts` `vertical-runs.ts`. | Adding a judgement happens here and under [docs/reference/validate/](docs/reference/validate/index.md), and nowhere else. **The language version does not move.** |
| `src/analysis/` | The analysis protocol — `contracts.ts` holds `koyu-context/1`, the input contract `assessment.ts` checks on arrival. | The one versioned contract in the tree that something actually verifies. Keep it that way. |
| `src/draw/` | **The region that does not freeze** — `plan.ts` `axo.ts` `section.ts` (SVG generation, on the shared `sheet.ts`). Outside the freeze ([docs/reference/stability.md](docs/reference/stability.md)). | Appearance may change freely. **The shape may not.** |
| directly under `src/` | `index.ts` (the public surface) `cli.ts` `mcp.ts` `parse-file.ts` (Node facade) `file-source.ts` (building composition) `drawing-file.ts` (sheet composition) `drawing-audit.ts` (preflight) `migrate.ts` (candidate comparison), and the **subpath entry points** that re-export a domain: `model.ts` `diagnostics.ts` `graph.ts` `form.ts` `diff.ts` `vocabulary.ts`. | `test/domains.test.ts` enforces the one-way dependency by machine; `test/public-api-subpaths.test.ts` holds each subpath's exports against an approved list. |
| `docs/` | **The published documentation. This is authoritative.** One tree, in English (`npm run gate:docs` counts the pages and checks every one is reachable). `start/` (tutorial) `why/` (explanation) `howto/` (procedures) `reference/` (normative — `muro/` `diagnostics/` `validate/` `cli/` `mcp/` `api/` `form/` `json/`) `examples/` `glossary/` `glossary.md` `img/` | **One page, one job.** Keep each page self-contained — never delegate to an ADR. If you change behaviour, fix the relevant page in the same change. |
| `docs/decisions/` | **ADRs** — why it was decided this way and what was rejected. **Not published.** | Decisions are append-only. **Never edited afterwards** (editing destroys the point of the record). To reverse one, write a new ADR. |
| `docs/log/` `docs/reviews/` `docs/notes/` | Work records, design reviews and working notes. **Not published.** All three are empty as of 0.21 — the names stay reserved in `website/scripts/publication.mjs`, so a file put back under one of them is unpublished from the moment it lands. | |
| The loose .md files under `docs/` | `checklists.md` (what a rippling change must touch, and which gate already holds each part) is the only **unpublished** one left; `policy.md` `writing-architecture.md` `modules.md` `horizon.md` `ifc-coverage.md` `ifcx-notes.md` `terminology.md` were deleted on 2026-08-10 and **their names are still on the deny-list**, deliberately. `glossary.md` `index.md` `roadmap.md` are published, so they are held to everything `docs/` is held to. | **A loose .md whose name is not on that deny-list is published silently** — the navigation gate counts it and passes, because it is reachable. Add the name before you add the file. |
| `examples/` | The bundled buildings — `joined-library/` `two-rooms` `office` `mansion` `house.muro` `house/` `tower/` `basement/` (the minimal example of vertical circulation) `complex/` (31,606 m2 gross) `twin/` (a twin-tower redevelopment of 141,449 m2 gross) `comparison/`. `steps/` holds where each stage of the [tutorial](docs/start/index.md) lands. | Once touched, `npm run check:examples` is the gatekeeper. |
| `conformance/` | **The substance of muro's definition.** Each case is complete with inputs and expectations alone and references not a single function of the processor — an implementation in another language can sit the exam. Expectations come in four kinds (the canonical form as bytes; diagnostics and the shape structurally; one point of the shape by JSON Pointer). Judgements from `validate` are excluded (that face does not freeze). | **Keep cases minimal.** An expectation may start as the implementation's output, but confirm one at a time that the norm actually says so — an expectation that is merely a copy turns misbehaviour into canon. Pin equivalences with pairs (a single case is no more than a copy of the implementation). |
| `test/` | [Acceptance tests](test/acceptance/README.md) and `node --test`. `domains.test.ts` (separation of the regions) `composition.test.ts` (the six rules of composition) `diagnostics.test.ts` (the diagnostics contract) and others. | Guarantees are fixed by tests. Prose in a specification has not landed anything. |
| `eval/` | The harness for agent-editing evals (`run.ts` `score.ts` `tasks/` `fixtures/` `control/`). | |
| `skills/` | Agent skills, one per question the processor answers — [koyu-author](skills/koyu-author/SKILL.md) writes muro (`check`), [koyu-draw](skills/koyu-draw/SKILL.md) prepares sheets (`sheet`), [koyu-validate](skills/koyu-validate/SKILL.md) judges a building and explains what the findings name (`validate`), [koyu-revise](skills/koyu-revise/SKILL.md) changes one without breaking the rest (`diff`). Installed by copy or zip ([skills/README.md](skills/README.md)); deliberately outside the npm package. | Its examples sit under `check:examples`. The notation subset and the rule table are restatements — if behaviour changes, fix the skill and the page under [docs/reference/](docs/reference/index.md) in the same change. **Every muro fragment in a skill must check green**; it is the most-copied text we ship. **They teach the notation, not architecture** — see law 14. |
| `website/` | The Docusaurus site. It reads `docs/` through `website/scripts/prepare-content.mjs` and the sidebar is **derived from the published tree, never hand-listed**. | `npm run gate:docs` generates the content first, then checks every page is reachable. |
| `export/ifc/` | IFC export, in Python (`koyu_ifc/`) on its own toolchain — `export-ifc.yml` runs it, deliberately apart from `ci.yml`. | It reads canonical JSON from `dist/`, so **it reads what ships, not what is in `src/`**. |
| `scripts/` | `gate.mjs` — the example gatekeeper behind `npm run gate:examples`. | |
| `editors/vscode/` | Editor support ([docs/reference/cli/editor.md](docs/reference/cli/editor.md)) — `syntaxes/koyu.tmLanguage.json` is **the one grammar** (shared by VS Code and Shiki/Docusaurus); `extension.js` selects `koyu check --json` or `koyu sheet --check --json` and maps diagnostics to source files. | Add a word and fix the grammar too. `test/grammar.test.ts` binds it to the implementation and the ledger. |

## Commands

```sh
npm run gate:core           # first check for composition, canonical data, differences and derivation
npm test                    # every test (node --test, run directly through tsx)
npm run schema:update       # regenerate the schema dictionary and editor keyword lists
npm run gate:docs:changes   # check reference updates across the branch before opening a PR
npm run gate:docs:examples  # replay the reviewed CLI and TypeScript examples and compare figures
npm run docs:inventory -- --out=out/documentation  # list definitions, tests and manual review items
npm run gate:schema         # read-only check of schema, reference tables and editors
npm run typecheck           # tsc --noEmit
npm run check:examples      # whether every bundled example passes check — changing the notation breaks this
npm run conformance         # the conformance suite — muro's definition itself (conformance/README.md)
npm run build               # emit dist/
npm run gate:quality        # full suite with expected results, suite assignments and PDF checks
npm run gate:sheets         # packed consumers, local Chrome and PyMuPDF
node dist/cli.js sheet examples/joined-library/drawings.muro --check --json

npx tsx src/cli.ts check    examples/two-rooms.muro         # the gatekeeper for structural consistency (it says nothing about architectural validity)
npx tsx src/cli.ts validate examples/tower/main.muro        # architectural judgement (not a guarantee of check)
npx tsx src/cli.ts layers   examples/house/main.muro --attrs # the strength order of the layers, and the provenance of each attribute
npx tsx src/cli.ts check bad.muro --json                    # with diagnostic codes (the human-facing output carries no codes)
npx tsx src/cli.ts check bad.muro --strict                  # warnings also exit 1
npx tsx src/cli.ts plan  examples/office.muro -l L2 -o out/office-L2.svg
npx tsx src/cli.ts axo   examples/complex/main.muro -o out/axo.svg   # solids come out as SVG too
npx tsx src/cli.ts section examples/house/main.muro --at X2+900          # the cut is named by a grid line, never by a coordinate
npx tsx src/cli.ts elevation examples/house/main.muro --face S
npx tsx src/cli.ts doors examples/mansion.muro /L9/A/ldk /out
npx tsx src/cli.ts json  examples/two-rooms.muro            # canonical JSON
```

The subcommands are `check` `validate` `layers` `diff` `migrate` `plan` `axo` `section` `elevation` `sheet` `doors` `graph` `stats` `levels` `runs` `light` `site` `json`. The contract and the actual output for each has its own page under [docs/reference/cli/](docs/reference/cli/index.md).

`--version` (or `-v`) takes no file and exits 0 — it prints which implementation you are running and which muro it reads and writes, which are separate versions. There is no dedicated `--help`. A call missing its arguments (including `--help`) prints the usage and returns **exit code 2**. The usage lines omit `plan`'s `-l/-o` and `doors`'s two path arguments, so for those read [docs/reference/cli/plan.md](docs/reference/cli/plan.md) and [doors.md](docs/reference/cli/doors.md). `section`'s required `--at` is on [section.md](docs/reference/cli/section.md).

## Building and drawing files

Keep `muro 2.1.0` and [`drawing 1.1.0`](docs/reference/drawing.md)
in separate entries. Run `check` on the building and `sheet --check`
on its drawing entry. Compare revisions with `diff` and `sheet --diff`.
Use `formBodies` for solid geometry. Preserve the upper ring and every
vertex height. See the [joined example](docs/examples/joined-library.md).

## The MCP server

`koyu-mcp` uses the official TypeScript SDK over stdio. See the [protocol](docs/reference/mcp/protocol.md) and [tool index](docs/reference/mcp/index.md#tools).

For a specification question, use [`search_documentation` and `get_documentation`](docs/reference/mcp/tools-documentation.md). Pass the selected `id` and returned `version` to the second call. Neither tool accepts `file`. Cite the section and version. A missing search result establishes no rule about support.

Building and drawing tools take an entry `.muro` path as `file`. Each call reads the files from disk. Keep the history in git.

The standard loop is this.

```text
model_summary → layers → write_layer → check ──error──→ fix it and go back to write_layer
                                         └───green───→ confirm the consequences with doors / light / site
```

Use `geometry` and `details` for selected hosts and `drawings` and `sheet` for output. Use the set as `file` when edits must pass drawing checks. `write_layer` writes by whole replacement and has no undo. **Commit before letting anything write.** Registration is in [docs/howto/install-mcp.md](docs/howto/install-mcp.md), a worked example of the loop is in [agent-loop.md](docs/howto/agent-loop.md), and if you get stuck see [debug-mcp.md](docs/howto/debug-mcp.md). The tool contracts are in [docs/reference/mcp/](docs/reference/mcp/index.md).

## The laws of this undertaking

1. **check is the gatekeeper.** Do not say you are done until `npm test`, `npm run check:examples`, `npm run gate:examples`, `npm run gate:docs`, `npm run conformance` and `check` on the file in question are all green.
1b. **Check preservation of meaning first.** Run `npm run gate:core` before the full suite. For every new or changed source fact, test a real edit and an equivalent spelling where one exists. Assert the expected canonical values and the affected field in the forward and reverse model differences. For geometry, measure the derived result and check the affected views. Document any intentional equivalence. Follow [the change checklist](docs/checklists.md#checking-model-changes) before updating a fixture.
2. **Green from check does not mean the building works.** All `check` says is "what is written is not self-contradictory as data" ([docs/reference/scope.md](docs/reference/scope.md)). Architectural validity is what `koyu validate` says, separately. Because the default between touching spaces is a wall, and so is a face onto the outside ([docs/reference/muro/defaults.md](docs/reference/muro/defaults.md)), a two-storey building that declares no door at all is **completely sealed while staying green**. Never claim "it works" on the grounds that it is green.
2b. **Do not mix the regions** ([docs/why/three-domains.md](docs/why/three-domains.md)). Do not add judgement to core. core returns `Diagnostic { code, severity }` and validation returns `Finding { rule, level }` — different from the type up. Adding a judgement takes one line in `VALIDATION_RULES` and one section under [docs/reference/validate/](docs/reference/validate/index.md), nothing more. **The language version does not move.**
3. **A change lands as a set of three — the ADR (why) + a test (the guarantee) + the published documentation (present tense).** A change missing any of them is unfinished.
3b. **Never hand-count a ledger that has a machine source.** The counts and spellings of diagnostic codes, validation rules, subcommands, MCP tools and public exports are cross-checked against the documentation by `test/docs-ledger.test.ts`. That is what killed sentences like "all 49 exports" and "51 diagnostics". `test/restatements.test.ts` holds the other half — that the *values* written into the prose of `docs/` and `skills/` still equal the ones in `src/`. **Before a change that ripples (a language version, a code, a subcommand, the attribute ledger), read [docs/checklists.md](docs/checklists.md)**: it names which parts a gate already holds, so the only work left is the part no test can reach.
4. **The published documentation is written in the present tense and rewritten in place.** Do not accumulate dates, "addenda", or "in v0.9 this was…". Versions belong to git.
5. **A diagnostic always carries a code, and severity is an attribute of the code** ([docs/reference/diagnostics/index.md](docs/reference/diagnostics/index.md)). The same code is never an error in one case and a warning in another. Add a code and add a section to the right family under [docs/reference/diagnostics/](docs/reference/diagnostics/index.md) (`test/docs-ledger.test.ts` catches omissions).
   **The population is the written declarations, provenance is always present, and the order is the order of the scan** ([docs/reference/diagnostics/reading.md](docs/reference/diagnostics/reading.md)). Check the values of interpreted attributes (the starred ones in the ledger) — never let a value that was written but not interpreted fall silently to a default. When touching `checkDiagnostics`, keep the granularity of the clauses at one scan (splitting by code family breaks the order).
6. **A change to the semantics of the language raises the language version** ([docs/reference/muro/version.md](docs/reference/muro/version.md)). Read the current version from `MURO_SUPPORT` in `src/core/model.ts`. **muro names the language; koyu names this implementation** — the version line is spelled `muro` from 1.2 and `koyu` at 1.1 and earlier, one spelling per version. What counts as meaning-preserving is defined by [docs/reference/stability.md](docs/reference/stability.md). Write the migration in an ADR and bring the examples up to the newest version. **Work through [docs/checklists.md](docs/checklists.md) → *Raising the language version*** — the version guards in `diagnose.ts`, the conformance cases deliberately pinned to old versions, and any vendored copy downstream are the parts no gate reaches.
7. **The ledger is the contract for vocabulary** (the three tiers of attributes in [docs/reference/scope.md](docs/reference/scope.md)). The single source in the implementation is `ATTR_LEDGER` in `src/core/vocabulary.ts`, and [docs/reference/muro/attributes.md](docs/reference/muro/attributes.md) is its copy. **A key absent from the ledger cannot be written unless it carries a namespace (`acme.sensor`)** — the boundary exists to distinguish "we have not looked at this" from "we looked and it is fine".
7b. **Update the schema dictionary in every change to the notation or serialized fields.** Before adding a word, check whether an existing path, projection, binding, attachment or field already expresses the operation. Justify a new spelling or a different domain in the ADR. Include indented options, owner changes, allowed values, host reads and writes, drawing settings and canonical JSON, even if no top-level word changes. Update the processor's field definitions and the matching reference tables. Run `npm run schema:update`, review and commit [the dictionary](src/schema.json) and any editor changes with the implementation, tests and relevant skills. Extend the generator and its independent checks for any new kind of syntax or record. Never exempt a row in a test to work around a missing entry. Run `npm run gate:schema` before committing. CI checks the tracked files without rewriting them.
8. **Keep Core, the API and the CLI free of runtime dependencies.** Install build dependencies in `devDependencies` only. Bundle the official MCP SDK only into the MCP executable. Keep its third-party notices with the distribution.
9. **Examples are written in the newest language version.** Introduce new notation and bring the examples along — the release test checks this.
10. **When writing a document, paste only output you actually ran.** Never paste guessed output.
11. **Everything written into this repository is English.** Code — comments, identifiers, test names, assertion messages, the `description` fields of a JSON Schema. The published documentation. The ADRs. The working notes. Commit messages and pull request bodies. Japanese belongs in conversation, and nowhere in the tree.
    **The reason is not consistency, it is plainness.** Written in Japanese, an explanation reaches for a compressed word, and the compression is usually a figure of speech — a gatekeeper, a door that opens, a ledger. The reader then has to unpack the figure before reading the point. English pulls the same sentence towards saying the thing outright. (It is not a cure: see law 12.) The second reason is that writing in one language and translating into another produces worse prose than writing in the target language from the start, and drafting in Japanese made that happen repeatedly.
    **Files still in Japanese are records, not a standing exception.** The ADRs under `docs/decisions/` are append-only and are never edited, so the older ones stay as they were written. The working notes at the top of `docs/` are rewritten into English when they are next touched, not in a sweep.
12. **Do not write in figures of speech.** A directory, a heading, an acceptance condition and an explanation all name what the thing does. Where a short coined phrase is tempting, write out what is being compared instead. The words this project already owns — the gatekeeper, the ledger, the frozen surfaces, the source — are its own vocabulary and stay; the rule is against importing new ones.
13. **Write the least that does the job.** A sentence the reader does not need is not free: it has to stay true, and when it stops being true it contradicts the page it sits on. `README.md` said "167 pages in Japanese and English" three lines below this page's "one tree, in English", and called the verdict ledger fifteen where it holds sixteen. **Neither could have been wrong if it had not been written.**
    - **Do not restate a count.** Name the thing and link to the ledger; the ledger says how many. A count is worth writing only where something reads it.
    - **Every link is a claim that the target still says what you think.** Carry the reader, then stop.
    - Law 3b is the same rule where a machine source exists, and law 12 is the same rule for coined phrases. This one covers what is merely surplus.
14. **This repository is about the notation and the processor. It does not teach architecture.** What koyu accepts, what it derives, what it reports and why belongs here in full. Deciding what building to write does not: the programme behind a brief, zoning, circulation strategy, core placement, what a building of a given kind needs that nobody asked for, dimensional systems (structural spans, lettable depth, lift cars per shaft), which of several repairs to prefer, which cautions to live with.
    **The reason is that the two travel differently.** A notation means the same thing everywhere: `boundary` is a relation between two spaces in Tokyo and in Lisbon, and what koyu derives from it does not change with the reader. Architectural knowledge does not travel at all. A corridor width, a lift count, the workable size of an escape stair, the storey height a use wants, what rooms a building of a given kind needs before anyone asks — every one of those is a country's regulation and building culture, and this repository's own version of them is Japanese practice. [docs/howto/choose-dimensions.md](docs/howto/choose-dimensions.md) said so on its own face and told the reader to replace the whole table if they design elsewhere; [docs/reference/validate/index.md](docs/reference/validate/index.md) calls its thresholds a coarse copy of the same practice. **Shipping that as though it were part of the language exports one country's conventions under the name of a notation**, and the reader who most needs the notation is the one those numbers fit worst.
    **Two questions settle a borderline case.** Would somebody building their own koyu application need it? — then it belongs here. Would leaving it out still let koyu work, and only make an agent's buildings worse? — then it does not.
    Calibration, because the line is easy to read too wide: "a boundary with no door cannot be walked through" is the language and is written here; "reach every room from the entrance through a common corridor" is architecture and is not. `t:100` and a 900mm door are what make an example read as a building and stay; a span ledger is a dimensional system and does not. Explaining what `OPN05` means stays; choosing which of five findings to fix first does not.
    **There is a second reason, and it is the one this page can act on.** Every other law here is enforceable against `src/`. An architectural claim is enforceable against nothing — there is no declaration to consult about whether a corridor should reach every room — so it never goes red, drifts in silence, and takes the page around it with it. `test/skills-boundary.test.ts` holds the part a machine can reach, which is `skills/`. Everywhere else this law is held by a person reading.

## Code Review Rules

### Preserve the published contract

- Flag a change that silently alters accepted `.muro` meaning, canonical JSON, a public API/CLI/MCP result, or diagnostic code, severity, or ordering without classifying it under `docs/reference/stability.md`. The safe path is to preserve the contract, or make the versioned break explicit and update the authoritative documentation, focused tests, and conformance cases together.

### Keep structural fact separate from architectural judgement

- Flag architectural judgement entering `src/core/` or `Diagnostic`, and flag deterministic consistency guarantees moving into `src/validate/` or `Finding`. Core may report contradictions in what was written; validation may report changeable architectural judgement and must not redefine the language.

### Never discard or invent source meaning

- Flag any parse, composition, serialization, or editor path that can silently drop written declarations or provenance, replace an uninterpreted value with a default, emit derived walls or floors as source, or change stable `uid` identity. Preserve written and unknown data, derive outputs from the model, and refuse unsupported transformations instead of approximating them.

## How a change ships

**Repository push permission.** Push only when the user explicitly instructs
you to `Pushして` for the specific change. Quoting that phrase, discussing the
rule, and requests to commit, include work in a PR or release it do not
authorize a push. This applies to every branch and tag, including updates
to existing PRs. Do not publish local commits through an API or another
client to bypass this rule. Until authorized, keep the work local. This
rule takes precedence over the publishing steps below.

**Work on a branch. Never edit in the working tree of `main`** — cut the branch before the first edit, not after the last one.

**It is four steps, and the fourth is yours.**

| # | Step | Who | What runs |
|---|---|---|---|
| 1 | Open the PR | you | `ci.yml` on push and pull_request — typecheck, test, `check:examples`, `gate:examples` |
| 2 | **Raise the version, inside the PR** | you | `test/release.test.ts` holds `package.json`, `package-lock.json`, `CITATION.cff` and `KOYU_VERSION`; and, when the language version moves, the `MURO_SUPPORT` row naming the release it ships in |
| 3 | Merge into `main` | the person | `ci.yml` again on `main` |
| 4 | **Create the release `v<version>`** | **you** | `publish.yml` re-runs the fast checks, verifies the tag against `package.json`, builds, and publishes to npm |

**Nothing creates the release but you.** `publish.yml` only consumes one — it fires on `release: published` and on `workflow_dispatch`, and nothing else in this repository or outside it makes a release. **Merging does not publish.** A release created by a workflow's own `GITHUB_TOKEN` would not fire `release: published` at all (GitHub suppresses that to stop loops), which is why the step is not automated and why it falls to the agent doing the work.

Use whatever reaches GitHub from where you are — `gh release create`, the REST API, the GitHub MCP tools, the web UI. The tag must be `v<the version in package.json>`; `publish.yml` compares them and stops on a mismatch rather than shipping the wrong version.

**Then confirm npm actually serves it.** The failure that matters is `main` carrying a new version while the registry still serves the old one, and nobody noticing until an install comes back stale.

> **Do not re-derive this from the record.** Every release is authored by the repository owner because you create it with their credentials, so the run history looks exactly like a person doing it by hand — and reads, wrongly, as though some automation outside the repository were responsible. It is not. It is you, and if you skip it nothing ships.

Publishing needs no token: npm Trusted Publishing (OIDC) trusts `publish.yml` itself as the identity.

## When you hit an error

The human-facing output of `check` carries no diagnostic codes. Add `--json` and the codes appear. To go from a code to the cause and the fix, use [docs/reference/diagnostics/](docs/reference/diagnostics/index.md) — every code has a section in its family page carrying its severity and how to fix it. To go from a symptom, use [docs/howto/by-symptom.md](docs/howto/by-symptom.md).

There are three traps people hit often. `grid` and `level` have no effect unless declared **before** use (`boundary` may forward-reference). To divide a space into a plan, make the parent a `zone` rather than a `space`. An opening onto the outside has several boundary segments, so select the edge with `edge:N/E/S/W` (N=+Y, S=-Y, E=+X, W=-X). Details are in [docs/howto/troubleshooting.md](docs/howto/troubleshooting.md).

## If you do not know the notation itself

Work through [docs/start/](docs/start/index.md). In 30–45 minutes it reaches a two-storey building and its plan. The reasons behind the shape of the notation are in [docs/why/](docs/why/index.md), and the list of syntax is in [docs/reference/muro/](docs/reference/muro/index.md) (one page per declaration, with an index holding all the syntax on one sheet).
