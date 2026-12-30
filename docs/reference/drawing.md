---
title: Drawing notation
mode: reference
---

# Drawing notation

Each drawing entry names one building. A sheet can refer to another
sheet or to an opening, member or joint from that building. Drawing files
have their own version and do not enter the building layers or Form.
See [view definitions](#drawing-definitions), [dimensions and references](#dimensions-selection-and-references), [schedules](#opening-schedule), [stairs](#stair-views) and [drawing checks](#drawing-checks).

Use [sheet](cli/sheet.md) to inspect and print the set. The
[Node API](api/index.md#drawing-sets) also accepts in-memory changes.

## Drawing entries and reusable frames

```text
drawing 1.1.0
source ./main.muro
import ./frames.muro

drawing A-101 A3 "Level 3"
  plan L3 1/150 details:WBay,Pair
drawing A-501 A3 "Opening schedule"
  schedule typed 1/30 columns:4
```

Start a new set with `drawing 1.1.0`. Only the entry file declares
sheets and their views. It takes exactly one `source`. A sheet
declaration has a number, frame and title. Imported frame files keep
their own headers.

The drawing version is independent of the building version. The headers
`drawing 1.0.0` and `drawings 1` both select the earlier grammar.

Use `drawing 1.1.0` for `details` or `crop` on `roof` and `ceiling` and for
`details` on `stair` with `view:plan`. Stair sections already accept
`details` in the earlier grammar.

To clip a roof plan with `crop`, upgrade the entry header to `drawing 1.1.0`.
Older imported frames can keep their headers.

Each file can import its own version
or an earlier one. To use an older reader, remove the newer options and
restore compatible headers throughout the import chain.

Each `import` loads frames and further imports. Paths are relative to the
file that declares them. Each imported file contributes once. Cycles,
duplicate frame names and duplicate drawing numbers are errors.
Building layers compose independently. Quoting and comments follow
[the building notation](muro/index.md).

For example, the imported `frames.muro` can contain

```text
drawing 1.1.0
frame A3 420,297
  viewport 14,14 392,244
  line 9,9 411,9 411,288 9,288 9,9
  line 9,263 411,263
  field project 14,278 5
  field title 135,278 5
  text SCALE 295,271 2.6
  field scale 295,281 5
  field number 367,281 6
```

`frame NAME WIDTH,HEIGHT` uses paper millimetres. Measure positions
right and down from the top left. The required `viewport X,Y WIDTH,HEIGHT`
reserves the rectangle for the drawing. A `line` connects successive
positions. A `text` row supplies literal text. A `field` takes `project`
(building name), `title`, `number`, `scale` or `page` (page/total).
Both use a left baseline position and a font size in millimetres.
After filling the title block, the command checks each label against
the paper edge, other labels, horizontal and vertical frame lines,
DXF TEXT and PDF text bounds. Native and DXF text use estimated
sans-serif advances. PDF lettering already converted to paths, scan
pixels, arbitrary imported linework and font substitution still need
visual review.

## Common information and revisions

An imported file supplies frames, `info` rows and further imports. The
entry supplies the source, language and sheet declarations. `info KEY
VALUE` accepts `project`, `office`, `client`, `author`, `checked`, `date`
and `status`. A key may occur once among all imports and once in the
entry. The entry wins regardless of declaration order. The project falls
back to the building name. Undefined fields print blank.

Use `revision CODE DATE "description"` once in the entry. An indented
revision on a sheet replaces all three values for that sheet. Use any
information key or `revision`, `issued` and `change` in a frame field.
`index all 1/1` lists declared sheet numbers with title, scales and
current revision. Printed continuation pages share their sheet's entry.

## Sheet language and annotations

```text
drawing 1.1.0
language ja
source ./main.muro

frame Paper 420,297
  viewport 14,14 392,230
  label title 14,268 2.6
  field title 14,279 5
  label scale 350,268 2.6
  field scale 350,279 5

drawing A-01 Paper "Entrance"
  plan L3 1/200 tags:typed
  text "Dimensions in mm" 14,253 3
  note "See A-02" 370,206 380,220 3
```

Declare `language ja` for Japanese or `language en` for English (default)
once in the entry. Imports inherit it. Use `label` with the same keys as
`field` to generate the translated headings of the title block.
A [detail name](muro/detail.md) can be written in Japanese and is shared by the schedule and the detail heading.
The language sets the automatic captions, schedule headings, opening
operation labels and names of the detail projections. A Japanese plan
uses room names and areas without printing source paths or type keys.
The SVG requests Japanese fonts. Install a Japanese typeface such as
Noto Sans CJK JP on the viewing and PDF printing machines.

Write the project name, room names, drawing titles, captions, literal
`text` and notes in UTF-8. Quoted strings may contain spaces.
These strings, opening codes and imported frame lettering retain the
written text in either language. Supply localized artwork for a preprinted
frame. The converter does not translate a scan or a PDF path.

Use `text "content" X,Y SIZE` in a drawing to place a note on every page.
Use `note "content" TIP_X,TIP_Y ELBOW_X,ELBOW_Y SIZE` for a leader.
Both use paper millimetres from the upper left and participate in the
label collision checks. The text extends away from the tip.
For a leader that must move with the geometry, write a
[detail note](muro/detail.md) in the local view instead.
Paper leaders are fixed and can cross geometry.

## Existing drawing frames

An indented `background` row places a single file behind the drawing.
The path is relative to the file declaring the frame. Use a blank frame,
reserve the area for the view and place the fields over the empty cells.
Each exported SVG embeds the frame. Reissuing the set requires the inputs.

```text
drawing 1.1.0
frame Bottom 420,297
  background ./office.dxf
  viewport 14,14 392,244
  field number 359,281 6

frame Side 420,297
  background ./borders.pdf page:2
  viewport 14,14 333,269
  field number 357,273 8
```

**DXF.** Use 2D text DXF in model space, lower left at (0,0), at one
drawing unit per paper millimetre. A missing or unitless `$INSUNITS` uses
this same convention. Explicit non-millimetre units fail. The reader
accepts UTF-8 and files declaring ANSI_932 in the initial header.
It draws LINE, straight POLYLINE and LWPOLYLINE, CIRCLE, ARC, left
baseline TEXT and translated BLOCK references (INSERT). It uses
monochrome solid strokes, explicit positive line weights and substitute
text fonts. An invisible entity (group 60 set to 1) contributes no ink.
For a classic POLYLINE this includes its vertex records up to the required
SEQEND. CAD plot styles, layer visibility and custom fonts do not
transfer. Use a file containing only the visible frame. Unsupported
entities, bulges, rotated or scaled inserts, attached attributes and
out-of-paper coordinates fail. Use a plotted PDF for complex frames.

**PDF.** The optional `page:N` is one-based and defaults to 1. The
selected visible page, including rotation, must match the declared
paper within 0.25 mm on each axis. The converter embeds paths, outlines
the frame lettering and retains embedded images. Scans stay images.
The frame is independent of the drawing. The importer does not trace
scans, interpret the title text or edit the source PDF. Check unusual
fonts, transparency, masks and print effects against the plotted source.
Conversion has a 30 second limit and a 64 MiB SVG limit per frame.

## Drawing definitions

Write `drawing NUMBER FRAME "Title"` and indent the views it contains. The number
starts with a Unicode letter or number and can continue with letters, marks,
digits, hyphens, underscores and periods. Each view supplies a target
and a scale `1/N` with a positive integer denominator.

| View | Target and options |
| --- | --- |
| `index all 1/1` | Page numbers, titles, scales and current revisions. Optional `rows`. |
| `site all 1/200` | Site polygons, side lengths, areas, the lowest occupied plan and projected roofs. A written azimuth supplies north. |
| `areas L2 1/100` | Outline areas and indoor, semi-outdoor and outdoor totals. A void carries an exclusion mark. |
| `ceiling L2 1/100` | Ceiling undersides, heights and falls on one level. |
| `roof all 1/100` | Visible upper surfaces of explicit and inferred roofs. Replace `all` with a level to isolate its roofs. |
| `interior /L2/hall 1/100` | Developed inside wall faces. Optional `face:N`, `E`, `S` or `W` selects an edge of the room. Optional `details` for opening fronts. |
| `stair /L1/stair 1/50` | Compact plan and profile of a resolved run, or a [selected projection](#stair-views). |
| `finishes all 1/1` | Room and area finishes, boundary and segment specifications. A level can replace `all`. Optional `rows`. |
| `parts all 1/1` | Opening groups, components and detail parts by material and placement. A level can replace `all`. Optional `rows`. |
| `plan L3 1/150` | One level. Optional `details` and `tags:typed`, `tags:all` or `tags:none` (default). |
| `section X5+4800 1/150 look:W` | A [cut reference](cli/section.md). Optional `look` and `details`. |
| `elevation S 1/160` | A [building face](cli/elevation.md). Optional `frame` names a grid frame. `details` selects opening fronts. |
| `detail ReadingBay 1/25 for:N3` | A [local detail](muro/detail.md). Omit `for` for a [standalone part](muro/detail.md#standalone-parts). Use `for` with a unique placement name or Form reference for host values. Use `view:plan`, `view:section` or `view:elevation` to isolate a projection. |
| `schedule untyped 1/125 columns:4 rows:2` | Select `all`, `typed`, `untyped`, `door` or `window`. Optional `details`. Columns default to 3 and rows to 1, each in 1–99. |

For ceiling and roof plans, check the [entry version](#drawing-entries-and-reusable-frames)
before using `details` or [`crop`](#dimensions-selection-and-references).
Both plans accept the same XY coordinates
as a floor plan. Increasing X goes right and increasing Y goes up, including
on a reflected ceiling plan. The visible surface changes. The plan axes
do not. A visible host includes the edge of a hole. A selected connection
supplies plan paths on that surface. Elevation paths are clipped to the
visible host face. An interior view uses the station on its boundary.
A stair plan can include plan paths at the selected stair.
Ceiling and roof plans, interior views and stair plans include the full
visible connection paths in the drawing bounds before an explicit crop.
Hidden connections do not enlarge the drawing.

`details:all` (default) includes eligible local replacements or opening
fronts. `details:none` retains ordinary cuts or opening outlines.
`details:D,WBay` selects named door or window types. Joint names also select the corresponding inserts. This setting
leaves opening sizes, grouping and counts unchanged.

### Measurements and projections

The area diagram uses the same units and categories as the area schedule.
Rectangles show side lengths in metres. Curves can contribute a signed
correction to the polygon area. The SVG stores both terms without paper
rounding. The ceiling plan shows absolute underside elevation (CL) and
clearance above the local floor (CH) where the room surface is available.
Separate floor slopes and steps split the labels. An inclined plane shows
the fall direction and slope. A curved roof shows its outside contour and
height range. Where roofs overlap, only the top surface is visible.

The room elevation measures distance along each wall datum, including
curved traces. Vertical limits follow the room section at the trace.
The development describes stations and heights. Do not use it as a
flattened fabrication pattern for a warped surface. Use `plan L1 1/10 crop:0,0,3000,2000` or
`section X1+2000 1/50 crop:0,-500,2500,9000` for a local view. Both
retain the building cut and selected replacements. The reader also accepts
`local` for a plan and `wall-section` for a section. These older spellings
require `crop` and exclude `dims`. The drawing list retains their spelling.

The finishes table reads `floor`, `finish.wall`, `finish.ceiling` and
`spec`. An area inherits unwritten room fields. A part counts once per
placed detail and part ID even if several projections show it. Repeated
placement references on separate rows carry subtotals. The parts table
does not infer hidden layers or quantities from a material name.

### Crop bounds, dimensions, selection and references {#dimensions-selection-and-references}

`align:left`, `align:centre` (default) and `align:right` position the
view horizontally in its box. On plans, sections and elevations use
`crop:x1,y1,x2,y2` for increasing model bounds in millimetres. A vertical
drawing uses its projected horizontal axis and absolute z. The crop clips
the paper marks too. It preserves scale. Cropped plans, sections and
elevations shorten dashed grid lines before printing while preserving
the alignment of the dashes with the full view. A plan omits the site
outline when its perimeter lies entirely outside the crop.
To clip a roof plan or ceiling plan to a rectangle with `crop`, check
the [entry version](#drawing-entries-and-reusable-frames).

- `dims:chain`, `overall`, `both` or `none` (default) select rows of
  dimensions at the grid intersections on the sheet axes. A vertical
  drawing also dimensions storey intervals. `grid-line:centre` (default),
  `dash` or `solid` sets the grid pattern.
- `levels:storeys` (default), `none` or `all` selects datums on vertical
  views. The last choice adds extreme panel heights per subject for
  floors (FL), ceilings (CL) and roofs (RF), in model coordinates.
- On a plan or section use `hatch:diagonal`, `solid` (default) or `none`
  and `cut-width:0.35` for the cut outlines. The width in paper
  millimetres must be positive and at most 2.
- `refs:A2,A3` uses distinct sheet numbers, each with a single view.
  A plan can call out a directed section, placed detail or opening
  schedule. A section can reference a detail at its cut. A schedule
  references a detail used by its selection. A missing or ambiguous
  number, self reference, or detail outside the selection is an error.

### Several views on one sheet

```text
drawing A-603 A3 "Opening elevations"
  detail Entry 1/15 for:E3 view:elevation box:0,0,182,244 caption:E3
  detail ReadingBay 1/20 for:N3 view:elevation box:190,0,202,244 caption:N3
```

Measure `box:x,y,width,height` in paper mm from the viewport's top
left. A single view defaults to the whole viewport. On a shared sheet
every view needs a box. Boxes must fit without overlapping. Each view
is centred at its stated scale. The caption and scale occupy the first
8 mm of its box. On shared sheets the caption defaults to the target.
A single view has no caption unless specified. The scale field reads
`As shown` when denominators differ. Give a schedule that spans pages
its own drawing.

## Opening schedule

```text
drawing A-503 A3 "Opening schedule"
  schedule typed 1/75 rows:4 fields:code,front,type,detail,width,height,sill,head,wall,qty,levels widths:29,46,29,35,23,23,23,23,56,20,85
```

Use `columns` for cards, or `fields` for a table. The comma-separated
list sets the columns and their order. Choose each field at most once
from `code`, `front`, `type`, `name`, `kind`, `qty`, `width`, `height`,
`sill`, `head`, `style`, `panels`, `hinge`, `swing`, `spec`, `fire`,
`detail`, `wall`, `levels`, `rooms`, `placements` and namespaced
opening keys such as `shop.glass`. Different namespaced values split
groups even when a sheet hides the column. The front uses the stated scale. A
`widths` list gives each column's width in paper mm, at least 12 mm.
Omit it for equal widths. `rows` sets the page capacity in either layout.

The first group of each type takes its type name. Further groups use
suffixes such as `Pair.2`. Untyped groups use `U01` and subsequent free
numbers. Codes skip reserved names and apply across the whole building
before filtering. They identify groups in a drawing set and can change
when the building changes. Plan tags use the same codes. Their leaders
point to the host station at cut height, clamped to the opening height.
Placement tries both sides of the wall and checks room labels, swing
boxes and prior tags. A crowded plan may require a larger drawing.

Each placement contributes once. Entries share kind, type, resolved
width, height and sill relative to the level, style, panel count, written
hinge and swing, spec, fire, detail and its resolved front paths. A
placement with its own detail appears separately. Host thicknesses and
counts by level appear in the entry. The schedule retains the Form
references in the SVG. Plan marks and schedules use the assigned asset
in every supported building version. For earlier Forms that omit the
asset, the drawing reads the type reference from the corresponding
source opening. The dimensions remain those of the resolved placement.

The front uses the authored elevation paths and the resolved opening
dimensions. In the archive, A-501 gives E3 an opening height of 2350 mm.
A-602 also dimensions the leaf from 18 mm above the sill to 38 mm below
the head, giving 2294 mm. Its plan, section and elevation use the same
placement. The schedule supplies its own dimensions and omits the
detail's notes and dimensions. An opening without a selected front
uses its outline, including declared curtain wall divisions. A sheet can
therefore include untyped openings without inventing types or joinery.

Entries fill rows, then additional pages. A single sheet uses
`NUMBER.svg`. A paginated schedule adds `-1`, `-2` and so on to both
the file name and printed drawing number. The whole set reserves declared
numbers and generated page numbers before `--id` selection. Numbers that
match after NFC normalization and conversion to lowercase conflict.
The command rejects these conflicts before writing files.

## Stair views

`stair` takes the departure space and a scale. With no other options it
prints the compact plan and profile. For a named route the developed
profile measures each flight on its centre line. A dashed break marks
the transfer across a landing. Its displayed length is schematic.

```text
stair /L1/stair 1/30 view:plan
stair /L1/stair 1/30 view:cross flight:F1 step:5
stair /L1/stair 1/50 view:longitudinal flight:F2 side:right
stair /L1/stair 1/10 view:longitudinal flight:F1 crop:-380,-370,880,1460
detail Finish 1/5 for:"/L1/stair#finish.F1.3" view:section
```

`view:plan` shows the whole run with the ascent and step division.
Check the [entry version](#drawing-entries-and-reusable-frames) before
selecting `details` for this view.
The two section views cut the building bodies. They include the
selected run, surrounding construction and eligible
[connections](muro/detail.md#stair-connections). `details:none`
suppresses inserts. `details:Finish` selects by definition name.
`flight` defaults to the first flight. Use the written name or the
automatic `F1` or `F2`.

- `longitudinal` follows a straight flight uphill along its centre.
  `side:left` or `side:right` moves the cut to the handrail axis,
  60 mm in from that edge looking uphill. The side cut prints a
  handrail height only when the selected flight carries a handrail
  on that side. The centre cut has no handrail height label.
  For a curved flight use a straight building cut or a cross section.
- `cross` cuts across the chosen tread at its midpoint. `step` counts
  treads from 1 within this flight and defaults to the middle tread,
  rounding up. The arrival floor has no tread number.

A `crop` requires a selected view. In a longitudinal view the first
coordinate measures distance uphill from the first riser. In a cross
section it measures distance from the left side. The second coordinate
is the building elevation. All coordinates are in millimetres. A crop
retains the printed scale.

A flight passing above itself has separate plan portions at the opening
and at any further overlap. They share the riser line at each split.
Read the step numbers and elevations across the portions. The compact
view adds the uninterrupted centre line profile. For a variable width,
the stair plan identifies the written width stations. The cross section
reports the width at the selected tread midpoint.

## Drawing checks

The check renders the current set in memory. It verifies the page numbers,
paper sizes, view targets, scale transforms and requested references in
the generated SVG. It does not read previously saved SVG or PDF files.
It compares printed tags and group counts with placements. On a
cropped plan or local plan it uses the opening centre on the displayed
wall. A tag whose centre lies outside the crop is omitted. The check
matches each placed opening to one declaration and compares its kind,
position, width, sill and head with the resolved building input.
It reads the visible code, quantity, width, height, sill and head in the
default schedule and the corresponding fields when selected in a table.
It measures the default dimension ticks and checks the opening outline
or selected front. For a simple front the check measures the rectangle's
width and height independently of its pen width. In a detail it checks the paths, including arc
parameters and cubic controls, relative to a common origin in each view.
It checks witness spacing and dimension text against the selected points.
It does not infer a dimension from free text.

The check resolves each selected cut and validates the insertions at
that station. The bottom and head of each opening and the extent of its
solids must match the placement on its host level within 0.01 mm. This
also applies when the body was built from the same opening record.
The check compares the plan cuts of walls and openings with the
scene in both directions and tests the projected limits of each elevation
subject. For openings, slabs and roofs it also computes section crossings
or elevation projections from body edges. Each panel must match the
reference, kind and corners of one projected panel within 0.01 mm in
model coordinates. A replaced opening uses the insertion check. For a
locally replaced slab or roof, the check compares total section area outside
the replacement intervals to within 1 mm² per host and kind. Each joint
window excludes only the projected interval of its own host. A wall window
cannot hide a missing strip of floor beside a floor replacement. Equal
areas can hide a displacement.

The check compares the endpoints of selected visible contours in the
SVG with the positions before encoding. It checks grid witnesses and
the positions and text of requested floor, ceiling and roof marks.
The two stages share the visibility calculation. These checks cannot
detect every missing edge or predict how a PDF viewer prints a page.

The scene check matches body counts, roles, rings and vertex heights.
The check also compares room and level areas, slab elevations and roof
vertices with the input and the room volumes. Where the slab starts at
the level's normal underside, it compares the total floor footprint to
the room, allowing for a flat roof occupying the same layer. Arrival
openings and displaced bases require separate review. The ceiling area
comparison excludes rooms linked to a void and levels with roof holes.
It uses the top faces of occupied cells in a fitted room and the room
region in an ordinary room.

For static material the check compares overlapping footprints against
the opposite height planes. For moving panels it splits the common
height at vertices and at crossings between cut vertices and opposite
edge lines, then checks inside the resulting intervals. These tests use
the sampled geometry and numerical tolerances. They cannot certify
clearance between continuous curves. Wall and slab intersections at
centrelines are excluded. Beams and columns are tested against openings.
Their penetrations and other intersections between unlike materials that
need interpretation appear as warnings. A warning does not fail the check.

When a [full opening cut](form/section.md#detail-replacement) keeps
the ordinary opening because the selected detail changes with height
or has no unique projection, the report names the drawing, cut, opening
and detail. Compare the section line with the named part's extent.
`details:none` and crops outside the replacement bounds suppress this
warning. A cut wholly outside a limited part can still show the rest
of the detail.

Grid dimensions use measured intervals. The renderer offsets crowded
labels or reports an error. Detail notes and dimensions can move on paper
without moving the measured points. Fixed paper leaders cannot cross
title text. The renderer estimates character advances and searches
alternative label positions. Plan labels prefer a clear text box entirely
within the room's outline. If no candidate fits, the renderer keeps a
clear anchor inside the room when available. Review the final print for dense room labels,
annotation lines across building geometry and font substitution.
The check does not certify construction, egress or print quality.
