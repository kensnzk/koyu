---
name: koyu-draw
description: Compose, check and print drawing sets from a muro building. Use for sheet numbers, plans, sections, details, opening schedules, frame imports, references and PDF export.
---

# Draw from a building

Use Node.js 22 or later and check `koyu --version` for muro 2.1.0.
Use the local executable. In a checkout, build with `npm run build`
and substitute `node dist/cli.js` for `koyu` from that directory.

Use separate entry files for the building and the drawing set. The
`source` reference is relative to the drawing file. Use `import` there
for shared frames, and in the building for building layers.

## A plan, its section and the opening register

Save this building as `main.muro` in a working directory.

```muro
muro 2.1.0
name ReadingRoom
grid X 0 3000 6000
grid Y 0 4500
level L1 0 h:3000 slab:200
level R 4000 slab:200
detail Leaf
  elevation point L 0,0
  elevation point H 1000,2200
  bind opening width:H.x-L.x bottom:L.y top:H.y
  elevation part frame metal L H.x,0 H 0,H.y
  elevation line swing symbol 965,36 35,1100 965,2164
asset D door detail:Leaf
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
boundary /L1/room /out
  door D edge:S
```

Save this adjacent file as `set.muro`. Keep an existing `drawing 1.0.0`
or `drawings 1` header for its original options. Use `drawing 1.1.0` for
`crop` or `details` on roof and ceiling plans and for `details` on a stair
plan. An entry can import frames of its own or an earlier version.

```text
drawing 1.1.0
source ./main.muro
language en
revision A 2026-12-20 "Opening set"
frame A3 420,297
  viewport 12,12 396,245
  line 8,8 412,8 412,289 8,289 8,8
  line 8,262 412,262
  field title 24,280 5
  field scale 250,280 4
  field number 362,280 5
drawing A-101 A3 "Plan"
  plan L1 1/50 tags:typed refs:A-201,A-501 dims:both
drawing A-201 A3 "Cross section"
  section X2 1/50 levels:all
drawing A-501 A3 "Openings"
  schedule typed 1/25 columns:3
```

```sh
koyu check main.muro --json
koyu sheet set.muro --list --json
koyu sheet set.muro --check --json
koyu sheet set.muro --id A-501 -o out
koyu sheet set.muro -o out --pdf out/set.pdf
```

Check all pages before issuing a selection. The check renders the current
set in memory. It does not inspect old files in the output directory.
Verify a known dimension on the exported PDF at the requested scale.
Printing needs local Chrome
or Chromium and Python 3 with PyMuPDF. Set `KOYU_CHROME` and `KOYU_PYTHON`
to their executable paths when discovery fails. The SVG command works
without the printer. For Japanese sheet labels choose `language ja` and
install a font covering the written text. This leaves authored names intact.

## Placement and checks

- Paper dimensions run right and down from the top left in millimetres.
  Keep the label baseline and text bounds outside the viewport. A frame
  can import PDF or DXF background geometry. Inspect the resulting text
  and page scale before adopting it.
- `X2` cuts the opening. The plan points to A-201 and A-501. If a
  reference fails, check the number, section line, level and selection.
  A schedule of `typed` openings excludes untyped placements. Select
  `all` with `tags:all` on the plan to include them.
- `Leaf` supplies the front and clear dimensions. Reuse `D` on a door.
  Edit the definition to revise the type. The register groups matching
  instances and reports quantity. Review every page if it paginates.
- Use `details:none` to suppress local inserts on a general view, or
  `details:Name` to select a definition. A `detail Name 1/5` view
  may need `for:` with the exact placed reference. Resolve the host,
  cut and replacement extents when a local insertion fails.
- On a fit error, compare the plotted model size at the specified scale
  with the viewport. Check the paper, scale and crop before changing
  any source dimension. Print at actual size.

For enlarged views use `plan` or `section` with `crop:x1,y1,x2,y2` in
model units. Select a separately issued connection with `detail` and
`for`. Its `scope:local` keeps it out of the general views.

### Stairs

Use `stair /L1/stair 1/50` for the compact sheet. Select `view:plan`,
`view:longitudinal flight:F2 side:right` or `view:cross flight:F1 step:5`
only when separate projections are needed. Use a full placement such as
`for:"/L1/stair#finish.F1.3"` on a repeated detail. Check the receiving
floor in the section and the plan of the level above. For a spiral,
match the shared riser on the two plans and check the tread widths
with cross sections. A developed profile follows the walking line.

## MCP

With `koyu-mcp` call `drawings` with the set `file` and `check: true`.
Use `sheet` with the same entry, `id: "A-501"` and `page: 1` for
one SVG. Use `plan_svg` on the building for a standalone view.
Its `scale` is SVG units per millimetre. Paper scales belong in the set.

## Host coordinates

Select a placement by label or quoted instance reference on a detail
sheet. Check the cut and crop after moving an element. A local point
moves with the host, a grid pair retains the grid intersection and a
contact follows the named centre, crossing or shared edge. Use `details` and the same XY `crop` on plans, reflected ceiling
plans and roof plans. Retain the floor plan orientation. Check the
section at the station for remaining material and report overlaps.
For a limited opening profile, check sections inside and outside its
span. An oblique cut through a moving wall can cross the end of a
profile with height. The building section then keeps the ordinary cut.
Check the warning in `sheet --check` or on standard error when printing.
For a drawing option, call `search_documentation` with its name as
`query` and `area: "drawing"`. Use `get_documentation` with the matched
`id` and returned `version` to check the syntax and entry header.

For MCP `sheet`, inspect `structuredContent.warnings` alongside the SVG
in `content[0].text`. A client that reads only the SVG should request
`drawings` with `check: true` first.
Use the drawing number, cut and opening reference to locate the affected
view. Review the named part's extent before changing the cut.

## Opening profiles in muro 2.1.0

Print a standalone detail with `detail Bead 1/1 view:section` without `for`. Verify the receiving plan and section separately. An anchored `use West Bead P at:A` places the section at a named point in the receiving view and keeps the source annotations on the part sheet.

For an opening bound in plan and section, write a single `section` inside a `part` block to span the width, or `plan` to span the height. Limit the span with `extend 120..480` or keep the view with `extend local`. Inline parts stay local. Read `host.width`, `host.height`, `host.sill` and `host.head` from placement inputs or type defaults before binding. Supply a width when reading it. Check OPN14 for overridden dimensions and compare the cuts and dimensions after any change.
