# Acceptance tests

Run `npm run gate:quality` with the [printing tools](../../docs/reference/cli/sheet.md#print-pdf).
Set `KOYU_EVIDENCE` to a local output file to save the results as JSON.

The [building](core.md), [geometry](geometry.md), [detail](details.md) and
[drawing](drawings.md) tables specify required values and their tests.
[Field assignments](fields.txt) cover every owner and key in the schema.
[Measured cases](outcomes.tsv) pin individual tests by suite and title.
[Supporting examples](observations.tsv) also state their inputs or expected results.
Keep calculations in the tests independent of the processor under test.
A missing, duplicate, pending or failing observation cannot satisfy a requirement.

## Test files by responsibility

Assign each test file to one row below. The file check detects missing suites.
The criteria above check the individual observations in those suites.

| ID | Acceptance criterion | Test files |
| --- | --- | --- |
| M01 | A room, zone and boundary resolve to the declared neighbours and valid references. | `core` |
| M02 | Layer strength, imports, local overrides and source locations survive composition. | `compose` `composition` |
| M03 | Recognised keys and retired spellings follow the version. Domain labels cannot select geometry. | `vocabulary` |
| M04 | Equivalent inputs produce the same canonical bytes and shape. Boundary direction and placement survive. | `canonical-property` `guarantees` `uniqueness` |
| M05 | Stable identifiers distinguish moves and renames. Model edits change the intended canonical value and appear in both diff directions. Equivalent inputs retain identity and form. | `identity` `diff` `core-meaning` `core-contract` `source-contract` |
| M06 | Crossing the 1.9 sill rule reports real opening movement, including reverse comparisons. | `migration` |
| M07 | Diagnostics preserve code, severity, order and the file and line of a written declaration. | `diagnostics` `refusal-outcomes` |
| M08 | Versioned examples meet independent canonical, diagnostic and shape expectations. | `conformance` |
| M09 | Current bundled examples retain their approved canonical and Form fingerprints. | `fingerprints` |
| M10 | Implicit boundaries respect explicit declarations. Spatial mode leaves undecided faces unresolved. | `defaults` `spatial-mode` |
| G01 | Grid insertion, naming, offsets and infinite named axes preserve the intended coordinates. | `grid-names` `named-axis` |
| G02 | Rotated grids, cells, ranges and frames preserve local dimensions and world intersections. | `grid-frame` `grid-cell` `frame-ranges` |
| G03 | Origin and azimuth survive serialization without displacing local geometry. | `frame` |
| G04 | Bands, compound rooms, uncounted areas and segments respect their area and connectivity semantics. | `band` `design2` `uncounted` |
| G05 | Polygon orientation, concavity, clipping, area and intersection obey the geometry tolerances. | `poly` `polygon` |
| G06 | Curved boundaries follow grid endpoints and local controls. Opening fit and separation use path distance. | `paths` |
| G07 | Floors, walls, ceilings and roof surfaces meet the written levels in cuts and bodies. | `surfaces` `grid-surfaces` `axis-areas` `joined-storeys` `roof` |
| G08 | Storey heights, slab thickness, openings, corner joins and intersections obey the written limits. | `vertical` `wall-join` |
| G09 | Stairs retain width stations, spiral openings, step heights, connected landings, arrival cuts, guards, declared clearance and joint placements. | `runs` `stair-arrival` `stair-construction` |
| G10 | Shaped rooms retain fixed members, vertical runs, voids, local levels and exposed slabs. Linings limit openings. | `shaped-combinations` |
| G11 | Rotated members and supported envelope faces retain dimensions in plan, section and projection. | `structural-members` `envelope-structure-views` |
| G12 | The Form and the 3D scene preserve derived geometry, elevations and references to the same bodies. | `derive` `scene` `geometry-integrity` `extra-projection` |
| G13 | Unrelated curves and height changes leave occupied areas and cuts intact. Rotations preserve area and opening intervals across seeded combinations. | `geometry-properties` `geometry-review` |
| Q01 | The takeoff distinguishes room allocations, roof projections, sloping surfaces and solid volumes. | `area-schedule` |
| Q02 | Curved room integrals agree across totals, site, zones, daylight, diff and drawings. Invalid paths cannot issue chord totals. | `curved-measurements` |
| Q03 | Multi-storey examples retain expected room counts, floor areas, cross-floor links and access. | `office` `house` `mansion` `tower` |
| D01 | Building geometry supplies drawing marks, legends and annotations without modifying the Form. | `draw` `marks` |
| D02 | A cut or projection on a named or rotated axis preserves its station, side and dimensions. | `section` `frame-drawing` `named-axis-draw` |
| D03 | Occlusion removes hidden lines while retaining visible holes, sloping edges, openings and captions. | `visible` |
| D04 | Adjacent faces lose internal seams. Touching contours keep holes, area, ridges and individual stair edges. | `visible-contours` |
| D05 | Local detail geometry binds real host dimensions and selects the correct placement on repeated use. | `detail` `detail-instances` `detail-review` `replacement-integrity` |
| D06 | Paired projections share material dimensions. Local replacement and visibility affect only the selected views. | `coordination` |
| D07 | Opening types, overrides, swing and slide direction, panels and clearance follow their host. | `opening-assets` `opening-operations` `opening-styles` |
| D08 | Component placement and asset references respect the hosting area and its constraints. | `component-assets` |
| D09 | Plan tags, fronts, dimensions, placement names and counts agree across schedules. Page IDs stay unique. | `drawing-file` |
| D12 | Developed walls, site, areas, soffits, covers, stair plans and cuts including split turns, cropped cuts and lists match the same building and its declared materials. | `drawing-views` `views-review` `stair-sheets` `underground-museum` |
| D11 | Source links, actual cuts, scene solids, printed counts, dimensions, revisions and changed pages agree across a set. | `preflight` `audit-review` `extra-audit` `drawing-integrity` |
| D10 | Frame import and PDF output preserve scale, paper dimensions, vector paths, printed contour positions and searchable Japanese text. | `frame-file` |
| A01 | Grid, surface, joint, stair and body dimensions match the measured examples in the [acceptance criteria](geometry.md). | `geometry-contract` `geometry-outcomes` `storey-outcomes` `arrival-contract` `flight-arrivals` `wall-contact` |
| A02 | Host bindings, places and replaced material match the [detail criteria](details.md). | `detail-contract` `source-outcomes` `record-outcomes` `selection-contract` `joint-selection` `detail-extent` `detail-profile` `grid-placement` |
| A03 | Printed dimensions, language, references and page selection match the [drawing criteria](drawings.md). | `drawing-contract` `drawing-outcomes` `stair-print-outcomes` `sheet-outcomes` `rail-contract` `sheet-observations` |
| V01 | Architectural assessments stay outside structural checks. Rule registration and JSON contracts reject invalid input. | `domains` `assessment-contract` `assessment-acceptance` |
| V02 | Built-in access, daylight, run, site and collision findings retain the declared rule and evidence. | `builtin-catalog` `builtin-access` `builtin-daylight` `builtin-geometry-assessment` `builtin-site-collision` |
| V03 | External checks handle absent context explicitly. TypeScript, CLI and MCP agree on assessment results. | `external-pack` `three-entry-points` |
| P01 | CLI commands and MCP calls return usable quantities, drawings, diagnostics and failure states. | `cli` `mcp` `entry-review` `client-outcomes` `extra-client` |
| P02 | Root exports, subpaths, package files and release version metadata match their contracts. | `public-api` `public-api-subpaths` `package-surface` `release` |
| P03 | Documentation, examples, editor syntax and authoring instructions match the implementation. | `docs-ledger` `documentation-search` `documentation-changes` `schema-dictionary` `grammar` `guide` `restatements` `skills-boundary` `editor-review` |
| P04 | Evaluation tasks load and the control catches inconsistent stored geometry and invalid documents. | `eval-control` `eval-harness` |
| P05 | Each file has one primary criterion. Missing, duplicate, empty, skipped, pending and failed test results prevent a complete report. | `quality-matrix` `acceptance` |
