---
title: Stability — what will not break
mode: reference
---

# Stability — what will not break

The header fragment omits the building. See [a complete example](../../examples/two-rooms.muro) with the declarations that follow it.

**1.0 is not the completion of features. It is the fixing of the surfaces promised not to break.**

## The version lines

Each version identifies a separate contract.

| Version | What it attaches to | Currently |
|---|---|---|
| **The muro version** | **the language, its semantics and the rules of composition.** "A file written this way keeps meaning this" | **2.1.0** |
| **The drawing version** | The sheet declarations, layout and frame settings | `drawing 1.1.0` |
| **The koyu version** | **the implementation.** "This implementation's surfaces will not break." It declares which muro it implements — `koyu --version`, `package.json`'s `muro` field, and the MCP `serverInfo` all say so, from one ledger | The package version |
| **The canonical JSON format version** | **the spelling.** The set of keys, their order, collation, normalisation, number notation | `koyu-canonical/2.1` |
| **The assessment context version** | **the input `koyu validate` takes** — the effective date and the external values a judgement is made against | `koyu-context/1` |

A building file declares only [the language version](muro/version.md). It announces semantics, not the maturity of a processor.

**A version is carried where something checks it, and nowhere else.** `koyu-context/1` is on this list because `validate` reads the string on arrival and refuses an input that does not match it. The shapes `validate` *returns* — `koyu-assessment`, `koyu-analysis` — carry no version at all: nothing reads them back, and judgement is [the face that does not freeze](../why/three-domains.md), so a version on it would announce a stability nobody intends to keep.

```muro-part
muro 2.1.0
```

**A separate format version is needed because the same semantics can be respelled with different keys.** Adding the `a` key, which preserves the written direction of a boundary, changed the spelling without changing one word of the language. The converse also happens: a language version can rise without the spelling moving.

### Building records and migration

The spellings [`muro 2.0` and `muro 2.0.0`](muro/version.md) select the same
building rules. Canonical JSON keeps the written version. A change between
these spellings affects only the version in the model difference.
Canonical format 2.1 covers all supported language versions. The format
identifier changes even for buildings without the new records. Compare
canonical bytes only within one format. Check the building version and
mode before interpreting its records.

An unindented [attachment](muro/detail.md#host-coordinates) requires
muro 2.1.0. Canonical format 2.1 includes the optional `placements` map.
Numeric triples follow the receiving element. A grid pair fixes plan
coordinates with a sampled host height. A third level fixes the datum.
An element reference locates a contact. The written references, side
and displacement survive composition. Only Form holds resolved stations.
A room's local offsets and axes follow its declared grid frame.
Differences use `members.placements` keyed by label. Earlier sources
omit the field and retain their existing placement semantics.

In muro 2.1.0 a single [opening profile](muro/detail.md#opening-projections)
can add views to Form. Check single-profile blocks before changing the header.
Use `extend local` to preserve one view. Explicit placement dimensions on
a bound opening are retained as `requested` in canonical JSON. Derived
projections and input defaults stay out of the source records.
The position of the entry version line does not affect projections,
including those of imported details.
A [standalone detail](muro/detail.md#standalone-parts) and a `use` row
with `at` require muro 2.1.0. Canonical format 2.1 stores their written
rows. Changing a profile changes its definition in a model difference.
Changing an anchor changes the receiving definition. The earlier
unanchored `use` syntax retains its meaning.

- [Paths](muro/paths.md) retain references and inline chains at each wall
  station. [Areas](muro/area.md#canonical-json) may use `cell` or `path`
  in place of `at`. Existing range, hole and frame records keep their shape.
  Named stations and end gaps require muro 1.9 or later.
- [Roof control nets](muro/roof.md#bicubic-surfaces) retain any specified
  tolerance. Explicit partial coverage records `partial: true`.
- [Detail rows](muro/detail.md#shared-fields-and-projections) keep NFC names,
  vertex references, replacement targets, ordered [opening elevations](muro/detail.md#opening-elevations)
  and the written `use` selection for wall and stair connections. Shared
  values resolve before placement. A part can read its selected host.
- [Stair rows](json/index.md#stair-rows) are optional. Directional stairs
  require no construction or detail rows. In the [schema dictionary](muro/attributes.md),
  `rows.flight.risers` specifies an integer with inclusive `min` and `max`.
- The final [opening type](muro/asset.md) supplies the placement defaults.
  Earlier editions use the defaults in effect at each reference. Check
  later `over asset` edits during migration. A placement override keeps a
  chosen value. A written sill fixes the bottom relative to the level.
  The [cross-version difference](cli/diff.md#opening-intervals) reports
  changed intervals on matched openings.

Canonical sorting includes nested attributes when other keys tie.
Recompute cached comparisons that ignored these attributes. The model
difference includes survey position and bearing.

### Derived geometry

[`formBodies`](form/index.md#reading-solid-geometry) exposes the solids.
The following results are derived from the building. They stay out of canonical JSON.

- [Fitted rooms](form/bodies.md) use the occupied floor and ceiling at
  intermediate wall stations. [Surface profiles](muro/paths.md#surface-references)
  accept local grids and parallel named axes. The first displaced room
  body can carry a `datumRing` for wall developments. [Integrated area](form/regions.md#curved-boundaries)
  feeds model queries, drawings and totals.
- [Fitted roofs](muro/roof.md#roofs-on-fitted-storeys) can meet on one level,
  stack with clearance and use projected holes or trims. A sampled roof
  with an overlapping return carries `folded: true`.
- A partial [void](muro/paths.md#fitted-storeys) cuts the lower ceiling
  at its common footprint, including curved edges. The [receiving floor](form/vertical-runs.md#arrival-floor-and-edge)
  opens for a connected run on ordinary and fitted storeys. Earlier
  language versions keep their slab and join rules.
- An opening can carry both a type and a detail. `FormOpening.asset`
  identifies its type and the opening reference identifies the placement.
  Earlier versions omit the type field.

### Drawing output

The [sheet command](cli/sheet.md) defines the arguments, exit codes, view
boxes, scale, schedule columns, codes and grouping. The
[drawing version](drawing.md) controls the available view options.
The reader accepts `drawing 1.1.0`, `drawing 1.0.0` and `drawings 1`.
Drawing settings leave building composition, Form and canonical JSON unchanged.
The [drawing language](cli/index.md#drawing-language) applies to generated
captions. Written text and identifiers retain their values.

The [drawing list](drawing.md) keeps the names `local` and `wall-section`
for cropped plan and section projections. Omitting [detail selection](cli/index.md#opening-details)
keeps all authored insertions in plans, sections and elevations. Panels tangent
to the elevation plane count as beyond it. Omitting the [stair projection](drawing.md#stair-views)
keeps the compact view.

SVG styling can change. Printed pages keep their paper dimensions. The
[frame rules](drawing.md#existing-drawing-frames) define placement and
the supported DXF subset. Vector frames retain their paths. Font substitution
and PDF effects depend on the renderer.

## The two lines need not arrive together

As things stand, **muro has reached 2.1.0 and koyu is still 0.x.**

That is not a lag; it is what having two promises means. muro 1.0 says "what could be read at this version stays readable with the same meaning"; koyu 1.0 would say "this implementation's surfaces will not break". **The language is settled and the implementation has promised no freeze at all** — the first can settle first, and it did.

Outside viewers carry their own versions and declare which muro they follow.

## What "meaning-preserving" means

Whether a change raises the language version depends on whether it is **meaning-preserving**. The word has a fixed meaning here.

> **A meaning-preserving change leaves canonical JSON, the graph, the tallies and the SVG unchanged when compared under the same output formats.** The number of diagnostics may change.

A [canonical format revision](json/index.md) can change the serialized
bytes without changing the building. Compare the same source under a
common format. For the move from 2.0 to 2.1, existing records must match
byte for byte after accounting for the `format` value alone. A change
to the building that the same text describes requires a language version
change. Adding a check alone does not.

An older declared version is **accepted only where the meaning is preserved**. Combinations where the declared version and vocabulary disagree are stopped by the [VER diagnostics](diagnostics/ver.md).

**Spatial mode is an explicit opt-in in muro 1.6.** Its unwritten faces stay unresolved; omitting the mode preserves the building reading. See [mode](muro/mode.md).

The optional canonical `mode` field requires that opt-in. Support for the
JSON format alone does not imply support for spatial mode.
See [JSON compatibility](json/index.md).

**One building-reading rule is exempt, and says so on its own page.** The rule that makes a face onto the outside a wall reaches every accepted version rather than being gated by the version line ([the version line](muro/version.md)). It is the only such exemption, and [BND08](diagnostics/bnd.md#bnd08) reports every file it reaches.

## The eight surfaces that freeze

| Surface | What is promised |
|---|---|
| **The grammar and semantics of muro 2.1.0 and earlier supported versions** | what could be read at this version stays readable with the same meaning |
| **The rules of composition** | layer strength order, resolution of single values, editing of sets, provenance. The same input always gives the same result |
| **[Identity](identity.md)** | same uid, same thing. The rules for paths and names |
| **[The three attribute tiers and namespaces](scope.md)** | including the promise that the carried tier is not read |
| **[The machine format](json/index.md)** | **it announces its format version.** The same input gives the same bytes — collation and normalisation are fixed. It holds the result of composition and holds no shape |
| **[The derivation rules](form/index.md)** | written out, with a reference implementation offered as API |
| **Structural diagnostics** | codes and severities. The meaning of green matches [the definition of scope](scope.md) |
| **The public API and the CLI** | parse, compose, canonicalise, question, derive. [The commands](cli/index.md), their arguments, their exit codes |

One point about diagnostics deserves emphasis. **Severity is an immutable property of a code.** The same code is never an error in one case and a warning in another. To change the weight, a new code is cut and the old spelling is retired.

## What does not freeze

**These may exist; it is explicit that they are outside the freeze.**

- **Shape generation and drawing** — `svgPlan`, `svgAxo`, `svgSection`, `svgElevation`, the CLI `plan` / `axo` / `section` / `elevation` / `sheet`, the MCP `plan_svg` / `section_svg` / `elevation_svg`. The CLI **surface** (subcommand names, arguments, exit codes) freezes; **the contents of the SVG do not**
- **[Architectural judgement](validate/index.md)** — the rule set and the output of `koyu validate`. This face grows
- **[The MCP toolset](mcp/index.md)** — grows by addition. [Writing](mcp/tools-write.md) requires a composed target. For staged 2.0 building edits choose `allowErrors` explicitly. Drawing writes require successful preflight
- **Round-tripping with and importing external formats**
- **Surfaces for people** — editor support, authoring
- **The meaning of carried-tier attributes**

### What must not change is the Form, not the SVG

Drawing takes all geometry from [`Form`](form/index.md). It may also take presentation resources,
such as component plan SVG bytes, but those resources supply no position, physical dimension or
identity. So **the look of the SVG may change at any time.** Colour, line weight, line style,
drafting conventions for symbols, page margins — none of that is on a frozen surface.

**What freezes is `Form`** — coordinates, component footprints, thickness, z ranges, direction,
subject identity, plan classification. Two `Form`s out of one composition is a defect; two SVGs
out of one `Form` is not.

That drawing does not assemble shape is machine-enforced. Tests check that the drawing side pulls
in none of the parts that assemble shape, that no [derivation constant](form/constants.md) is
spelled inside the drawing code, and that the black bands in a plan are exactly the "cut intervals"
of `Form`.

## Checking an implementation

The repository's conformance cases pair building inputs with portable
expected values. An implementation can check their canonical records,
diagnostics and geometry without running the drawing tools. The cases
include a roof control net, a variable-width flight and detail projections.

For koyu, `npm run acceptance` and `npm run gate:quality` run the same
required observations, including drawing and PDF checks. They need the
[printing tools](cli/sheet.md#print-pdf). Missing, skipped, pending or
failing observations prevent a pass. The tests measure the documented
inputs and outcomes. Execution counts alone cannot establish conformance.

## Neighbouring pages

- [Scope](scope.md) — what a green `check` means
- [Identity](identity.md) — the two tiers of the uid guarantee
- [What koyu does not hold](not-held.md) — what is given up instead of frozen
- [Form](form/index.md) — the thing on the frozen side
- [Canonical JSON](json/index.md) — the face that announces a format version
- [The koyu version line](muro/version.md) — the version a file declares
- [VER diagnostics](diagnostics/ver.md) — when an older version is accepted
