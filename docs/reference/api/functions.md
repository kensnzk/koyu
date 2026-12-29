---
title: Functions by module
mode: reference
---

# Functions by module

Use the import path in each section. Optional arguments have a `?`. Lengths and world coordinates use millimetres unless stated otherwise. See [imports and examples](index.md) and the [installed declarations](index.md#where-to-read-a-signature) for field types. Names inside inferred return types such as `Input` and `DetailOptions` can be local to the declaration file.

## Parsing and consistency {#root}

`@kensnzk/koyu`

Parse first, then check the resulting `Model`. A parse failure can throw `SourceError` with `line`, `raw` and optional `file` and `code`. See [input failures](../diagnostics/syn.md).

- `parse(source: string): Model` — Read one string without file imports.
- `parseFiles(files: Record<string, string>, entry: string): Model` — Compose in-memory files keyed by slash-separated paths. Imports resolve relative to each importing key. A missing file fails composition.
- `parseWith(loader: LayerLoader, entry: string): Model` — Call `loader(undefined, entry)` first, then `loader(importerKey, ref)`. The `LayerLoader` returns `{key, src}`. A read failure becomes a source error.
- `tokenize(line: string, ln: number): string[]` — Split one line on unquoted whitespace, discard double quote delimiters and stop at an unquoted `#`. An unmatched quote throws at `ln`.
- `check(model: Model): CheckResult` — `CheckResult` groups messages in `errors` and `warnings`.
- `checkDiagnostics(model: Model): Diagnostic[]` — Each `Diagnostic` carries a `DiagnosticCode` and a severity. Results follow scan order, including warnings. Also exported by [diagnostics](#diagnostics).
- `toCanonical(model: Model): string` — Serialize the composed data as a [canonical JSON](../json/index.md) string. Also exported by [model](#model).
- `requireMuro(muro: string): void` — Return normally for a readable version number such as `"2.1.0"`. Throw an error otherwise. See [checking language support](index.md#depending-on-a-language-version-rather-than-a-package-range).

Version constants — `DEFAULT_LANGUAGE_VERSION`, `NEWEST_LANGUAGE_VERSION` and `SUPPORTED_LANGUAGE_VERSIONS`. See [version support](#model).

## Spaces, areas and versions {#model}

`@kensnzk/koyu/model`

`Model` contains spaces keyed by path. `EXTERIOR` (`"outside"`) identifies the implicit exterior in [boundary relations](index.md#reading-a-boundary-that-has-no-second-space). Use [`toCanonical`](#root) for serialization.

- `displayName(s: Space): string` — Use a string `name`, otherwise the last path component.
- `effectiveAttr(model: Model, s: Space, key: string): AttrValue | undefined` — Read the space first, then the deepest ancestor zone with the key. Return `undefined` if none supplies it. See the [inheritance example](../muro/attributes.md#a-zone-hands-a-key-down-to-the-spaces-beneath-it).
- `isOutside(s: Space): boolean` — Test for numeric `outside:1`.
- `isVoid(s: Space): boolean` — Test for numeric `void:1`.
- `isSemiOutdoor(model: Model, s: Space): boolean` — Require a region and a boundary of kind `open` or with `air` set, joining the space to a declared outside space.
- `isIndoor(model: Model, s: Space): boolean` — Require a region and exclude outside, void and semi-outdoor spaces.
- `isCoveredAbove(model: Model, s: Space): boolean` — Test plan overlap with a space at a higher level elevation. Missing region, level or elevation prevents a match.
- `areaM2(s: Space): number | undefined` — Return the region area in m² rounded to hundredths, or `undefined` without a region. A stored curve error propagates.
- `zoneAreaM2(model: Model, zonePath: string): number` — Sum the rounded areas of indoor descendants by path prefix, even without a zone declaration. See the [prefix, rounding and empty result example](index.md#entrances).
- `heff(model: Model, s: Space): number | undefined` — Return effective height. For a ceiling profile use its highest resolved underside above the floor plus board thickness. For `ceiling-z` use the specified underside offset plus the board. A resolved detail uses its ceiling binding plus the board, or returns `undefined` without that binding. Otherwise use numeric space `h`, then level `h`, possibly `undefined`. Conflicting ceiling definitions or a nonpositive `ceiling-z` offset throw `SourceError`.
- `gridPoint(model: Model, token: string, line?: number): Pt` — Resolve a [grid pair](index.md#resolving-a-grid-intersection) to world coordinates. Unknown or non-intersecting lines throw `SourceError`, with line number defaulting to 0.
- `levelsSorted(model: Model): Level[]` — Return levels in ascending `z` order.
- `newUids(model: Model, count?: number): string[]` — Generate random identifiers with `crypto.getRandomValues`, excluding existing space and zone IDs. This does not assign them. The default count is one. A nonpositive or nonintegral count throws `RangeError`.
- `speaksMuro(muro: string): boolean` — Test whether this release reads the requested language version.
- `koyuSince(muro: string): string | undefined` — Look up the first supporting koyu release in `MURO_SUPPORT`. Return `undefined` for an unknown row.
- `versionLine(): string` — Return the text printed by `koyu --version`, including the processor version `KOYU_VERSION`.

This module re-exports [the root constants](#root). `DEFAULT_LANGUAGE_VERSION` applies to an omitted declaration. `NEWEST_LANGUAGE_VERSION` is the last entry in `SUPPORTED_LANGUAGE_VERSIONS`.

Space and boundary records — `Space` `Zone` `Area` `Boundary` `BoundaryKind` `Seg` `Opening` `Asset` `Attrs` `AttrValue`.

Grid and site coordinates — `Level` `Pt` `Rect` `Edge` `GridRef` `GridAxis` `NamedGridAxis` `GridFrame` `FrameGridPosition` `SiteOrigin` `SitePolygon` `Azimuth`.

Members and drawing lines — `Column` `ColumnDecl` `BeamDecl` `FoundationDecl` `RoofDecl` `DrawnLine`.

## Diagnostic codes {#diagnostics}

`@kensnzk/koyu/diagnostics`

`DIAGNOSTIC_CODES` maps each `DiagnosticCode` to its severity. The root and this module share `Diagnostic`, `DiagnosticCode` and [`checkDiagnostics`](#root). See [codes, causes and repairs](../diagnostics/index.md).

## Attribute keys {#vocabulary}

`@kensnzk/koyu/vocabulary`

`ATTR_LEDGER` groups [attribute specifications](../muro/attributes.md) (`AttrSpec`) by element and key. `AttrTier` distinguishes the treatment of a key.

- `attrSpec(elem: string, key: string): AttrSpec | undefined` — Return the element's own entry or `undefined` for an unknown element or key.
- `isNamespaced(key: string): boolean` — Test `^[a-z][a-z0-9_-]*(\.[a-z0-9_-]+)+$`. For example, `acme.sensor` passes and `sensor` fails.

## Boundary geometry and routes {#graph}

`@kensnzk/koyu/graph`

`NeighborInfo` always has a `path` and a `boundary`. Its `space` is absent for the [implicit exterior](index.md#reading-a-boundary-that-has-no-second-space). A `Segment` gives the two endpoints. A `Route` gives the door count (`doors`) and ordered space paths (`path`).

- `neighbors(model: Model, path: string): NeighborInfo[]` — List incident boundaries and their opposite sides, including the implicit exterior. An unconnected path gives an empty array.
- `segmentsFor(model: Model, b: Boundary): Segment[]` — Resolve one boundary to its segments. An implicit exterior boundary uses the remaining uncovered perimeter.
- `envelopeGaps(model: Model, s: Space): Segment[]` — Return the perimeter intervals left after removing contacts with other spaces on the same level and segments covered by declared walls or open boundaries. A space without a region or level gives an empty array.
- `passable(b: Boundary): boolean` — Accept open and stair boundaries, reject shafts and voids, and require a door on other kinds.
- `doorsBetween(model: Model, from: string, to: string): Route | undefined` — Minimize doors crossed. Open and stair crossings cost zero. An unknown endpoint or unreachable destination gives `undefined`. Spatial mode throws.

## Model changes {#diff}

`@kensnzk/koyu/diff`

`ModelDiff` records changes between two compositions. See [comparison and identity](../cli/diff.md) for matching by path or stable identifier.

- `semanticDiff(a: Model, b: Model): ModelDiff` — Compare composed values from `a` to `b`. Swapping the arguments reverses the direction of changes.

Changed fields and matched items — `FieldChange` `ChangedItem` `RenamedItem` `GridChange` `BoundaryChange` `BoundaryItem` `ColumnItem` `SpaceItem`.

## Geometry and quantities {#form}

`@kensnzk/koyu/form`

Derive [`Form`](../form/index.md) from a checked model. `DeriveOptions` controls the cut height (`cut`) and working dimensions for sketches (`roofSketches`). See [`DERIVATION_CONSTANTS` and `TOLERANCES`](../form/constants.md).

- `derive(model: Model, opts?: DeriveOptions): Form` — Resolve spaces, boundaries, openings, members and plan geometry. The default cut is 1200 mm. Spatial models can retain unresolved contacts.
- `formBodies(form: Form): FormBody[]` — Each `FormBody` identifies its source and solid geometry. Preserve every vertex height and any distinct upper outline. See [solid geometry](../form/index.md#reading-solid-geometry).
- `areaSchedule(form: Form): { levels: { level: string; indoorM2: number; semiOutdoorM2: number; outdoorM2: number; }[]; roofs: { assumptions: string[]; surfaceAreaM2?: number | undefined; ref: string; level: string; projectedAreaM2: number; modeledProjectionM2: number; }[]; implicitRoofSlabs: { space: string; level: string; areaM2: number; }[]; columns: { ref: string; level: string; areaM2: number; volumeM3: number; }[]; beams: { ref: string; level: string; areaM2: number; volumeM3: number; }[]; foundations: { ref: string; type: "pad" | "strip" | "mat"; level: string; areaM2: number; volumeM3: number; }[]; }` — Group non-void space areas by level and exposure. Physical quantities use fitted geometry. Area fields use m² and volume fields use m³.
- `bandLine(seg: Segment, cx: number, cy: number, w: number): Seg2` — Return a `Seg2` of length `w` parallel to `seg` and centred at `(cx, cy)`. A zero-length input gives two coincident endpoints.
- `band(seg: Segment, cx: number, cy: number, w: number, t: number): Pt[]` — Return the four corners of that band with thickness `t`.
- `thicken(x1: number, y1: number, x2: number, y2: number, t: number): Pt[]` — Offset both ends of a line by half the thickness on each side to form a quadrilateral.
- `columnRect(c: Pick<Column, "x" | "y" | "w" | "d" | "basis">): Pt[]` — Return the world footprint, respecting the column basis.
- `runPrism(s: RunSolid): FormPrism` — Convert a `RunSolid` box or inclined slab to a `FormPrism` with outline `poly` and per-vertex `bottom` and `top` heights.
- `axisOf(edge: Edge): SectionAxis` — Map E and W to X, N and S to Y.
- `defaultLook(axis: SectionAxis): Edge` — Look west for X, north for Y.
- `sectionForm(form: Form, spec: SectionSpec): FormSection` or `sectionForm(form: Form, spec: LineSectionSpec): LineFormSection` — `SectionSpec` uses a `SectionAxis`, coordinate and view direction to produce a `FormSection`. `LineSectionSpec` gives a `LineFormSection` with [coordinates along the directed cut](../form/section.md).
- `elevationForm(form: Form, face: Edge): FormSection` or `elevationForm(form: Form, face: Edge, grid: GridFrame): LineFormSection` — Project the requested face. Supplying a grid frame selects the directed-line result.
- `sectionArea(polygon: SectionPt[]): number` — Each `SectionPt` has coordinates `u` and `z`. Return the absolute polygon area in mm² for millimetre coordinates.

Model and host geometry — `FormInput` `FormSubject` `FormLevel` `FormSite` `FormSpace` `FormBoundary` `FormSeg` `FormOpening` `FormSwing` `FormComponent`.

Structure and enclosure — `FormColumn` `FormMember` `FormFoundation` `FormPanel` `FormRoof` `RoofVertex` `Slab` `SlabKind`.

Vertical circulation — `FormRun` `VerticalRun` `RunForm` `RunPart` `RunDevice`.

Plan and section records — `FormPlan` `PlanEntity` `PlanRole` `PlanSubject` `PlanClass` `SectionEntity` `SectionClass` `SectionSubject` `SectionLine`.

## Analysis, identities and JSON {#analysis}

`@kensnzk/koyu/analysis`

An `AnalysisDefinition` computes facts. Select one by `AnalysisRef` with a matching `ComponentIdentity` (`id` and `revision`). Pass registry, profile and context in `RunAnalysisOptions`. The `runAnalysis` result is an `AnalysisReport` with schema `ANALYSIS_FORMAT`.

- `runAnalysis<T extends JsonValue>(model: Model, analysis: AnalysisRef<T>, options: RunAnalysisOptions): AnalysisReport<T>` — Run a reachable analysis in the selected profile and context. Read `result.artifact` for the result and `context` for inputs used. An unknown or unreachable reference throws `AssessmentConfigError`. Spatial models are unevaluated.
- `isComponentIdentity(value: unknown): value is ComponentIdentity` — Require own enumerable data properties `id` and `revision`. The ID must match `COMPONENT_ID_PATTERN` (`^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$`) and the revision must be a nonblank string.
- `sameIdentity(a: ComponentIdentity, b: ComponentIdentity): boolean` — Compare both ID and revision exactly.
- `isJsonValue(value: unknown): value is JsonValue` — Return false if the JSON check throws.
- `assertJsonValue(value: unknown, path?: string, ancestors?: Set<object>): asserts value is JsonValue` — Accept finite JSON primitives, dense arrays and plain or null-prototype records. Reject cycles, accessors, sparse entries, extra array keys and hidden or symbol members. On failure `JsonBoundaryError` gives the `path`, starting at `$` by default. The ancestor set tracks the active recursion path.
- `canonicalJsonValue(value: unknown): JsonValue` — Validate first, copy recursively, preserve array order, convert negative zero to zero and insert object keys in code point order. JavaScript still enumerates array-index keys first in numeric order.
- `codePointCompare(a: string, b: string): number` — Compare Unicode code points and return `-1`, `0` or `1` for less, equal or greater.

Inputs and dependencies — `AnalysisRunContext` `AnalysisRequirement` `ContextRequirement` `ContextSnapshot` `ContextReader` `ContextRead` `ContextDecode` `ContextKey` `ContextEntry` `ContextSource`.

Results and their sources — `AnalysisResult` `AnalysisArtifact` `Evidence` `Quantity` `SubjectRef` `SourceRef` `SourceLocation` `AuthorityCitation` `JurisdictionRef` `EffectiveRange` `MissingInput` `ExecutionIssue`.

Value types — `JsonValue` `JsonPrimitive` `JsonObject` `DeepReadonly`.

## Assessment configuration and findings {#validate}

`@kensnzk/koyu/validate`

`AssessmentRegistryInput` supplies analyses, rule sets and profiles. Pass the resulting `AssessmentRegistry`, a profile and context in `AssessmentOptions`. The `AssessmentReport` uses schema `ASSESSMENT_FORMAT` and records a `RuleRun` per selected rule. See [profile selection](index.md#nothing-judges-unless-you-name-it) and [report fields](../validate/index.md).

- `createAssessmentRegistry(input: AssessmentRegistryInput): AssessmentRegistry` — Validate component definitions and build a local registry. `AssessmentConfigError` exposes `code` and a structured `problem` (`AssessmentConfigProblem`). Registration does not evaluate a model.
- `assess(model: Model, options: AssessmentOptions): AssessmentReport` — Resolve configuration and run the selected rule sets. Invalid configuration throws. Inspect each `RuleRun.state` for `evaluated`, `not-applicable`, `indeterminate` or `error`. Only failed outcomes yield findings. No findings alone cannot establish that every rule ran.

Registry components — `ComponentKind` `Profile` `ProfileRef` `RuleSet` `RuleSetRef` `RuleSetPurpose` `Rule` `RuleRunContext`.

Report records — `RuleEvaluation` `RuleOutcome` `OutcomeStatus` `AssessmentFinding` `FindingLevel` `AssessmentSummary`.

## Schematic profile and rules {#builtin}

`@kensnzk/koyu/validate/builtin`

`SCHEMATIC_PROFILE` selects `SCHEMATIC_RULE_SET`. Use `SCHEMATIC_PROFILE_ID` and `SCHEMATIC_RULE_SET_ID` as versioned references. `SCHEMATIC_RULES` and `SCHEMATIC_ANALYSES` contain definitions. `SCHEMATIC_ANALYSIS_IDS` contains references.

- `createSchematicRegistry(): AssessmentRegistry` — Build an independent, immutable registry for the schematic screen. Importing this module has no registration side effect.

Each definition is paired with its `_ID` reference. The linked pages give the inputs, tests and interpretation for each family.

| Family | Analysis and rule exports | Results and settings |
|---|---|---|
| [Access](../validate/access.md) | `ACCESS_ANALYSIS` `ACCESS_ANALYSIS_ID` `ACCESS_BACKOFHOUSE_RULE` `ACCESS_BACKOFHOUSE_RULE_ID` `ACCESS_PARKING_RULE` `ACCESS_PARKING_RULE_ID` `ACCESS_THROUGHTENANT_RULE` `ACCESS_THROUGHTENANT_RULE_ID` `ACCESS_UNREACHABLE_RULE` `ACCESS_UNREACHABLE_RULE_ID` `ACCESS_VOIDONLY_RULE` `ACCESS_VOIDONLY_RULE_ID` | `AccessAnalysisValue` `AccessRouteObservation` `CrossedSpaceObservation` `PassableNeighbourObservation` `PassableNeighbourhoodObservation` `CAR_WIDTH_MIN` |
| [Daylight](../validate/daylight.md) | `DAYLIGHT_ANALYSIS` `DAYLIGHT_ANALYSIS_ID` `DAYLIGHT_RATIO_RULE` `DAYLIGHT_RATIO_RULE_ID` `DAYLIGHT_UNKNOWN_RULE` `DAYLIGHT_UNKNOWN_RULE_ID` | `DaylightAnalysisValue` `DaylightSpaceFact` `MissingHeightOpeningFact` `DAYLIGHT_DIVISOR` `DAYLIGHT_AREA_EPSILON` |
| [Door collisions](../validate/column.md) | `DOOR_COLUMN_COLLISIONS_ANALYSIS` `DOOR_COLUMN_COLLISIONS_ANALYSIS_ID` `COLUMN_BLOCKS_DOOR_RULE` `COLUMN_BLOCKS_DOOR_RULE_ID` | `DoorColumnCollisionsAnalysisValue` `DoorColumnObservation` `ColumnObservation` `DoorSegmentObservation` |
| [Sliding storage](../validate/column.md#storage) | `OPENING_OPERATIONS_ANALYSIS` `OPENING_OPERATIONS_ANALYSIS_ID` `SLIDING_STORAGE_LEAVES_SPACE_RULE` `SLIDING_STORAGE_LEAVES_SPACE_RULE_ID` `SLIDING_STORAGE_OVERLAPS_OPENING_RULE` `SLIDING_STORAGE_OVERLAPS_OPENING_RULE_ID` | `OpeningOperationsAnalysisValue` `OperationPoint` `OperationSegment` `SlidingStorageLeafObservation` `SlidingStorageObservation` |
| [Site](../validate/site.md) | `SITE_ANALYSIS` `SITE_ANALYSIS_ID` `SITE_AREA_RULE` `SITE_AREA_RULE_ID` `SITE_ESCAPE_RULE` `SITE_ESCAPE_RULE_ID` `SITE_FRONTAGE_RULE` `SITE_FRONTAGE_RULE_ID` | `SiteAnalysisValue` `SiteMetricsObservation` `SitePointMm` `SitePolygonObservation` `SiteRoadObservation` `SiteSpaceRelationObservation` `SITE_AREA_TOLERANCE_M2` `SITE_CONTAINMENT_TOLERANCE_MM` `SITE_FRONTAGE_MIN_MM` |
| [Vertical runs](../validate/runs.md) | `VERTICAL_RUNS_ANALYSIS` `VERTICAL_RUNS_ANALYSIS_ID` `ESCALATOR_USUAL_SLOPE_RULE` `ESCALATOR_USUAL_SLOPE_RULE_ID` `RAMP_DECLARED_SLOPE_RULE` `RAMP_DECLARED_SLOPE_RULE_ID` `RUN_DISCONNECTED_RULE` `RUN_DISCONNECTED_RULE_ID` `STAIR_PROPORTION_RULE` `STAIR_PROPORTION_RULE_ID` | `VerticalRunsAnalysisValue` `VerticalRunFact` `TREAD_MIN_MM` `STEP_RULE_MM` `RAMP_SLOPE_EPSILON` `ESCALATOR_SLOPE_BAND` |

`CAR_WIDTH_MIN` is a vehicle door width in mm. `DAYLIGHT_AREA_EPSILON` is an area allowance in m². The ramp tolerance and escalator range use slope ratios. `STEP_RULE_MM` bounds twice the riser plus the tread.

## Views, marks and scenes {#draw}

`@kensnzk/koyu/draw`

For [sheet coordinates](index.md#svg-sheet-coordinates), use the `DrawingSheet` functions. For SVG alone use their `svg` counterparts. `DRAWING_STYLES` lists the supported `DrawingStyle` values. `SLIDE_GAP` is the plan spacing for sliding leaves.

Pass `PlanOptions` for plans, `SectionOptions` for an axis cut, `LineSectionOptions` for a directed cut, `ElevationOptions` for a face and `AxoOptions` for an axonometric view.

- `svgPlan(model: Model, opts?: PlanOptions): string` — Draw a plan as SVG.
- `planSheet(model: Model, opts?: PlanOptions): DrawingSheet` — Return the plan with dimensions and a world-to-sheet transform.
- `svgSection(model: Model, opts: SectionOptions | LineSectionOptions): string` — Draw an axis or directed-line section as SVG.
- `sectionSheet(model: Model, opts: SectionOptions | LineSectionOptions): DrawingSheet` — Include the transform for the selected cut. Use `SectionGuide` for reference guides.
- `svgElevation(model: Model, opts: ElevationOptions): string` — Draw the specified elevation as SVG.
- `elevationSheet(model: Model, opts: ElevationOptions): DrawingSheet` — Include the transform for the selected face.
- `svgAxo(model: Model, opts?: AxoOptions): string` — Draw an axonometric view as SVG.
- `detailSheet(form: Form, { name, opening, ...options }: DetailOptions & { name: string; opening?: string; }): { svg: string; width: number; height: number; }` — Draw [local views](index.md#local-detail-views). A missing or ambiguous host or unavailable requested view can throw `RangeError`.
- `prepareDrawings(model: Model, opts?: DeriveOptions): { planSheet: (options?: Omit<PlanOptions, keyof DeriveOptions>) => import("./sheet.js").DrawingSheet; sectionSheet: (options: Omit<SectionOptions, "roofSketches"> | Omit<LineSectionOptions, "roofSketches">) => import("./sheet.js").DrawingSheet; elevationSheet: (options: Omit<ElevationOptions, "roofSketches">) => import("./sheet.js").DrawingSheet; }` — Share derivation across [multiple sheets](index.md#multiple-sheets-from-one-model). Call the returned methods with per-view options.
- `planMarks(form: Form, level: string, opts?: MarkOptions): Mark[]` — Return one `Mark` per [plan graphic](../form/marks.md) before styling. Set `slideGap` in `MarkOptions` to override `SLIDE_GAP` in mm.
- `sceneOf(form: Form): Scene` — Produce a [`Scene`](../form/index.md#scene) for a 3D viewer.
- `writtenOf(model: Model): Written` — The `Written` lookup resolves `boundarySpec`, `segSpec`, `openingSpec`, `boundaryAttr` and `openingAttr` from marks or scene nodes. Supply the canonical boundary index and, where required, the segment or opening index. Missing values give `undefined`. Indexing `model.boundaries` directly can select a different boundary.

Plan records — `MarkRole` `MarkSubject` `MarkArc` `MarkNote`.

Scene records — `SceneFacts` `SceneLevel` `SceneNode` `SceneSubject` `SceneRole` `ScenePrism` `SceneLine` `SceneMark`.

## File inputs and sheet output {#node}

`@kensnzk/koyu/node`

`Input` means an entry path or a loaded `DrawingSet`. `Overlay` takes an absolute path and returns replacement text or `undefined` for a disk read. These reads are synchronous. Supplying text does not write it to disk.

- `parseFile(filePath: string): Model` — Read UTF-8 and resolve imports relative to their declaring layers.
- `parseFileWith(filePath: string, overlay?: (absPath: string) => string | undefined): Model` — Try the overlay on the spelled absolute path and its resolved identity before reading the file.
- `componentSvgFiles(model: Model, level?: string): Readonly<Record<string, string>>` — Read relative plan SVG files for placed components, optionally on one level. Keys are asset names. The winning attribute's layer supplies the directory. Missing artwork throws.
- `loadDrawingSet(entry: string, overlay?: Overlay): DrawingSet` — Read drawing imports and check the building. Invalid declarations throw. Frame backgrounds remain files.
- `listDrawings(input: Input): { source: string; language: Language; files: string[]; drawings: { id: string; title: string; frame: string; paper: Point; info: Record<string, string>; views: { options: { [k: string]: string; }; kind: string; target: string; scale: number; box?: import("./draw/paper.js").Box; }[]; }[]; }` — Return resolved sheet and viewport metadata without printing.
- `checkDrawings(input: Input): { ok: boolean; errors: string[]; warnings: string[]; pages: string[]; checks: Record<string, number>; }` — Inspect projections and printed pages. Caught errors appear in `errors` and set `ok` to false. See [inspection checks](../cli/sheet.md#inspect-without-writing).
- `renderDrawings(input: Input, selected?: string, onWarning?: (message: string) => void): Map<string, string>` — Map printed page numbers to self-contained SVG. Omit `selected` for all drawings. An unknown drawing ID throws. The callback receives [opening section warnings](../form/section.md#detail-replacement) with drawing numbers.
- `drawingFile(input: Input, selected?: string, onWarning?: (message: string) => void): Map<string, string>` — Alias of `renderDrawings`.
- `diffDrawings(before: Input, after: Input): { buildingChanged: boolean; sourceChanged: boolean; settings: string[]; affected: string[]; added: string[]; removed: string[]; }` — Compare canonical building data and source paths. `settings` lists drawing IDs with changed, added or removed settings. `affected` includes pages whose SVG bytes changed and all `added` and `removed` page IDs.
- `sheetPdf(pages: ReadonlyMap<string, string>): Buffer` — Print the supplied SVG pages to PDF bytes. Uses temporary files, a local Chrome or Chromium process and Python with PyMuPDF. Missing [prerequisites](../cli/sheet.md#print-pdf) can throw.
