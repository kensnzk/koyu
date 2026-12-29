# koyu (戸牖) — writing architecture, not buildings

> 鑿戸牖以為室、当其無、有室之用
> *Cut doors and windows to make a room; it is the emptiness within that makes the room useful.* — Laozi, ch. 11

[日本語](README.ja.md)

**muro is the notation; koyu is the toolchain that reads it, and the name of this undertaking.** A `.muro` file declares which language it is written in, and the two carry [separate version lines](docs/reference/stability.md).

An exploration of text-native architectural description with **space as the primary element**. A wall is not a thing — it is the boundary between two spaces. An opening is a connection cut into a boundary. The source describes spatial regions, their boundaries and the dimensions of authored roofs and structural members. Core derives their geometry for drawings and quantities. A whole building fits in a few hundred lines of text, which puts architecture on the same ground as git and LLMs, and makes it light enough to be a candidate for city-scale connection.

## Documentation

**[docs/](docs/index.md) is the documentation, and it is authoritative.** Laid out by what you came to do.

- **[docs/start/](docs/start/index.md)** — the tutorial: one room to a two-storey house in 30–45 minutes. **If you are learning koyu, start here.**
- **[docs/why/](docs/why/index.md)** — the explanations: why space is primary, why a boundary is a relation, why the form must be unique.
- **[docs/howto/](docs/howto/index.md)** — recipes, by goal and by symptom.
- **[docs/reference/](docs/reference/index.md)** — the normative reference: [every `.muro` word](docs/reference/muro/index.md), [the diagnostics](docs/reference/diagnostics/index.md), [the verdicts](docs/reference/validate/index.md), [the CLI](docs/reference/cli/index.md), [the MCP server](docs/reference/mcp/index.md), [the API](docs/reference/api/index.md), [the derived form](docs/reference/form/index.md), [canonical JSON](docs/reference/json/index.md).
- **[AGENTS.md](AGENTS.md)** — the entry point for LLM agents working in this repository.

To look up the installed version's rules offline, [connect `koyu-mcp`](docs/howto/install-mcp.md).
Use [`search_documentation`](docs/reference/mcp/tools-documentation.md#search_documentation)
to find a section and `get_documentation` to read it. No building file is required.

This is a complete building entry.

```muro
muro 2.1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

`koyu plan` draws the walls along the relation between the room and the exterior.

![Plan of a single room](docs/img/start-01-one-room.svg)

Extend the grid and add the adjacent room with its exterior relation.

```muro
muro 2.1.0
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

![Plan of two rooms, with a wall standing between them](docs/img/start-02-two-rooms.svg)

**A wall appears. There is no operation anywhere that draws a wall.** A wall is the boundary relation between two spaces, derived from the layout of those spaces. Where a pair of touching spaces has no declaration, that means "wall" rather than "undefined".

A two-story office — corridor, core, offset walls off the grid lines, stairs/elevator, vertical consistency — is about 100 lines ([examples/office.muro](examples/office.muro)). At schematic-design resolution, an outline can locate a [roof or canopy](docs/reference/muro/roof.md) before its height is chosen. A [horizontal beam](docs/reference/muro/members.md) can locate the underside that appears in section. Vertical consistency is enforced as a declared invariant — ceiling height + slab above ≤ floor-to-floor height (ADR-0002).

![Office level 1 plan](docs/img/office-L1.svg)

A 10-story double-loaded apartment building — 43 units, elevator + exterior stair, roof, unit type A with its interior layout — is written in [examples/mansion.muro](examples/mansion.muro). The typical floor is written once and the span `/L2..L9/A` expands it across eight floors (ADR-0004). An L-shaped living room is a union of rectangles; units are `zone`s (counted aggregation), so subdividing a unit into rooms never loses the language of net area (ADR-0005). A double-height void is a vertical boundary of `type:void` — even the absence of a floor is written as a boundary (ADR-0006). `doors` answers "how many doors from the 9th-floor living room to the street"; `light` gives a first-pass check of the 1/7 daylighting ratio for habitable rooms.

![Apartment typical floor plan](docs/img/mansion-L5.svg)

The mixed-use example is **[examples/tower/](examples/tower/)** — an 11-storey mixed-use corner building (retail below, housing above, a penthouse floor, ~4,786m² GFA) composed from 9 files. Its site is an irregular pentagon: its surveyed site vertices are written in local millimetres with `polygon` — it lives in its own quarantined layer (site-geometry.muro) and the derived area, building containment, and the site boundary line on the plan all follow from it. The same model includes a two-storey entrance void, interlocking L-shaped units, balconies, a low-rise roof terrace written as an exception-floor *diff layer*, door/window assets with an auto-door, explicit grid-referenced positions, and one unit type subdivided into rooms. 178 spaces / 543 boundaries check clean; 66 habitable rooms pass the 1/7 daylight test; "how many doors from the 9th-floor living room to the street" answers 4.

A building can also be written as a set of files and composed — additive layering inspired by USD, with no silent overrides (layer strength is deliberately not adopted, ADR-0010) ([examples/house/](examples/house/)): a base layer declares the shared foundation (grid, levels) exactly once and `import`s the door/window assets, the site, and each floor — authored separately, merged additively, with conflicts (duplicate paths, duplicate asset names, re-declared grids) rejected at build time with file:line provenance. `koyu check main.muro` is the build gate for the whole building. Door/window types are `asset`s — Revit's Family, USD's Reference — referenced by instances that override their defaults (`door SD1 sill:800`), and opening positions can be written against the grid (`at:Y2+1820`) with overflow and overlap validated (ADR-0010).

## Getting started

Use Node.js 22 or later. Build this checkout for muro 2.1.0 and
[drawing 1.1.0](docs/reference/drawing.md). Verify the local reader
before changing any 1.9 entry with [migrate](docs/reference/cli/migrate.md).

```sh
npm ci
npm run build
node dist/cli.js --version
node dist/cli.js check examples/joined-library/main.muro
node dist/cli.js sheet examples/joined-library/drawings.muro --check --json
node dist/cli.js sheet examples/joined-library/drawings.muro -o out/library
```

The [joined library exercise](docs/examples/joined-library.md) connects
rotated and main grids across three levels. It combines curved walls,
an atrium, sloping surfaces, separate roofs, local joints and a typed
door register. The drawing file chooses views, detail inserts, frames,
language and scale. The building supplies their geometry and dimensions.
[PDF output](docs/reference/cli/sheet.md) needs Python with PyMuPDF and
Chrome or Chromium. For a single room start with the [tutorial](docs/start/index.md).

The [underground museum](examples/underground-museum/README.md) pairs
plans, sections and details with the source for the curved galleries,
the rotated sculpture wing and the court windows.

## Usage

```sh
npm test

npm run koyu -- check examples/two-rooms.muro        # consistency check
npm run koyu -- plan  examples/two-rooms.muro -o out/two-rooms.svg
npm run koyu -- doors examples/two-rooms.muro /L1/a /out   # → 2 doors
npm run koyu -- graph examples/two-rooms.muro        # the space graph
npm run koyu -- stats examples/two-rooms.muro        # areas (centerline)
npm run koyu -- json  examples/two-rooms.muro        # canonical JSON (machine form)
npm run koyu -- diff  a.muro b.muro                  # semantic diff, in the language of composition

npm run koyu -- plan   examples/office.muro -l L2    # per-level plans
npm run koyu -- levels examples/office.muro          # a textual section (height stack-up)
npm run koyu -- doors  examples/office.muro /L2/office /out   # → 4 doors (via the stair)
npm run koyu -- stats  examples/mansion.muro         # areas, zone rollups, efficiency ratio
npm run koyu -- light  examples/mansion.muro         # rough 1/7 daylight check
npm run koyu -- site   examples/house.muro           # site area, frontage, coverage, FAR
npm run koyu -- check  examples/house/main.muro      # multi-file composition: the build gate
npm run koyu -- site   examples/tower/main.muro      # showcase: polygon site, two roads, FAR
```

## LLM connection

Start the local stdio server with `node dist/mcp.js`. See the
[client setup](docs/howto/install-mcp.md) and [tool contracts](docs/reference/mcp/index.md).
The [agent skills](skills/README.md) cover authoring, drawing, revision
and validation. Install each folder separately from the processor.

## Layout

`src/core` interprets the model, `src/draw` prepares the graphics and
`src/validate` runs optional assessments. The [Form reader](docs/reference/form/index.md#reading-solid-geometry)
exposes the bodies used in sections and 3D. The [Node API](docs/reference/api/index.md#drawing-sets)
can check drawing sets and compare revisions in memory. The TypeScript
processor has zero runtime dependencies. Only the MCP executable bundles
the official MCP SDK.

## The name

戸牖 (*koyu*) means doors and windows — openings. Laozi, chapter 11: cut doors and windows to make a room; it is the emptiness — the space — that makes the room useful, not the walls. For a notation in which space is primary, walls are relations, and openings are connections cut into boundaries, this is the oldest source there is. The homophone 固有 (*koyu*, "proper / intrinsic") is also intended: every space is addressed by a human-readable proper name, its hierarchical path.

The file extension is `.muro` (室, *muro* — room). The unit a file holds is not a building component but a room.

## License

Code (src/, test/, examples/, …) is under the [Apache License 2.0](LICENSE). Documents under docs/ are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Citation metadata is in [CITATION.cff](CITATION.cff).
