---
title: Japanese building and regulatory terms
mode: reference
---

# Japanese building and regulatory terms

The output of koyu and the bundled examples use **terms from Japanese architectural practice and the Building Standards Act**. This page is for looking them up. The words of koyu itself are in the [glossary](../glossary.md).

The [documentation search](../reference/mcp/tools-documentation.md#search_documentation) uses the Japanese terms in the first column to find the corresponding English terms. The tables explain how koyu handles each concept. Local rules for counting areas, exemptions and allowances depend on the jurisdiction.

## Grids, spaces and drawings

| Term | Definition | How koyu treats it |
|---|---|---|
| 通り芯・通芯・通り心・通り軸・グリッド grid | Reference lines for positions and dimensions | Declare [grid](../reference/muro/grid.md) stations in millimetres. |
| 回転・斜め rotated | A grid at an angle to the primary grid | A [rotated frame](../reference/muro/grid.md#rotated-orthogonal-frames) keeps its axes perpendicular. For an oblique intersection within a single grid, see [inclined Y lines](../reference/muro/grid.md#inclining-the-y-grid-family). |
| 空間モード spatial mode | A model with undecided walls and openings | Declare [`mode spatial`](../reference/muro/mode.md) in the entry file. |
| 未決境界・未決の境界・未確定境界・未確定の境界・未解決境界・未解決の境界 unresolved boundary | A face whose treatment remains undecided | [Spatial mode](../reference/muro/mode.md#unwritten-boundaries) lists the face in `Form.unresolved`. |
| 図面 drawing | A view or schedule on a sheet | The [drawing entry](../reference/drawing.md#drawing-entries-and-reusable-frames) specifies the drawing version separately from the building version. |
| 屋根図・屋根伏図 roof plan | A view from above the roofs | [`roof`](../reference/drawing.md#drawing-definitions) selects all levels or a single level. |
| 切り抜き・切り抜く・切り出し・切り出す・トリミング・切り取り・切り取る crop | A rectangular limit on a view | [`crop`](../reference/drawing.md#dimensions-selection-and-references) takes increasing bounds in millimetres. |

## Creating and saving files

| Term | Definition | How koyu treats it |
|---|---|---|
| 新規ファイル・バージョン・版 muro version | The language version to declare in a new building file | See the [muro version line](../reference/muro/version.md). |
| 書き込み・保存・上書き write_layer | Replacing a layer through MCP | [`write_layer`](../reference/mcp/tools-write.md#write_layer) returns `written` to indicate whether it saved the replacement. |

## Support and evaluation

| Term | Definition | How koyu treats it |
|---|---|---|
| 未対応・非対応 unsupported | A restriction stated in the specification | A [search miss](../reference/mcp/tools-documentation.md#sources) alone does not establish a restriction. |
| 未評価・判定不能 indeterminate | An assessment could not decide a rule or a subject | Inspect [rules and outcomes](../reference/mcp/tools-verify.md#states) separately. |

## Area and ratios

| Term | Definition | How koyu treats it |
|---|---|---|
| 延床面積 gross floor area | The sum of the floor areas of every storey | The `Total` from `stats` and `Total floor area` from `site`. Derived as the wall-centerline area of spaces that have a region and a level and are neither `void`, `exterior`, nor semi-outdoor |
| 建築面積 building footprint area | The horizontal projected area of the building seen from directly above | `Building footprint` from `site`, derived as the union of the horizontal projections of the interior spaces. Canopies and balconies are handled roughly |
| 敷地面積 site area | The horizontal projected area of the site | `Site area` from `site`. Derived by the shoelace formula if a `polygon` exists, otherwise as the union of the spaces within the site and the building projection. Write a survey figure in `zone /site … area:` and the two are reconciled |
| 建蔽率 building coverage ratio | Building footprint ÷ site area. A term of Article 53 of the Japanese Building Standards Act | `site` derives it as `building coverage ratio`. It is never checked against a permitted limit |
| 容積率 floor area ratio (FAR) | Gross floor area ÷ site area. A term of Article 52 | `site` derives it as `floor area ratio`. Neither the restriction by front-road width nor the exemptions (parking, common corridors) are applied |
| 専有面積 net (exclusive) floor area | The part a unit owner uses alone | The `exclusive` figure on the `By lease.category:` line of `stats --by lease.category`. The key is the author's own — koyu carries it and reads nothing into it. Write it on a zone and a dwelling divided into rooms counts as one dwelling alongside one that is not |
| 共用部 common area | Corridors, stairs, lift lobbies — what everyone uses | The `common` figure on the same line |
| レンタブル比 rentable ratio | Lettable area as a share of gross floor area | The percentage beside the `rentable` figure, taken against `Total` |
| 壁芯 wall centerline | The middle of the wall thickness | Room area uses the wall centreline. A centred wall extends half its thickness on each side. |

## Height and section

| Term | Definition | How koyu treats it |
|---|---|---|
| FL floor level | The finished floor height of a storey | The second positional of `level L2 4000` |
| 階高 floor-to-floor height | From the FL of one storey to the FL of the one above | `levels` reports the difference between consecutive `z` values as `storey height`. A level range can specify the interval with `pitch:`. |
| 天井高 ceiling height | From finished floor to finished ceiling | `h:` on a `level`. It can be overridden per space |
| 床組み厚 slab thickness | The floor structure with its finishes and plenum | `slab:` on a level. For an ordinary room below that level, `check` compares the slab thickness plus the effective ceiling height with the storey height. |
| 懐 plenum | The space above the ceiling | Never written. Floor-to-floor minus ceiling height minus the slab above appears in `levels` as `left over` |
| 矩計 section stack-up | The drawing that cuts the building vertically and traces the heights of each part | The textual section that `levels` prints |
| 基準階 typical floor | A storey whose plan repeats | Begin the path `/L3..L10/` and write it once |
| 例外階 exception floor | A storey that differs from the typical floor | Write only the difference, in a separate layer |
| 地下階 basement storey | A storey below ground level | `level B1 -3700 … underground:1`. **Never inferred from a negative z** — it is a declaration |

## Site and landscape

| Term | Definition | How koyu treats it |
|---|---|---|
| 接道 road frontage | The length along which a site adjoins a road (Article 43) | `site` sums the segments between the road and spaces under the selected site zone. The schematic profile checks each road against 2000 mm. |
| 前面道路 front road | The road the site adjoins | `space /road-s road:22000 outside:1`. The width is written in millimetres. |
| 隣地境界 neighbouring boundary | The line between this site and the next | An edge of the `polygon`, or a boundary between a space within the site and an exterior such as `/out/n` |
| 隅切り corner cut | Cutting the corner off a site at an intersection | Write a `line` indented under the boundary |
| 歩道状空地 pedestrian setback | Part of the site used as though it were a pavement | A space with a region on L1 and `outside:1`. |
| 塀・フェンス wall, fence | A structure enclosing the site | Use `spec:` to describe the boundary. Add `air:1` when it admits outside air. |

## Rooms and use

| Term | Definition | How koyu treats it |
|---|---|---|
| 居室 habitable room | A room used continuously for living, working or leisure. A term of Article 2(4) | **Never inferred from the type.** Whether it is in scope for daylight is written as `daylight:1` or `daylight:0`, because a change of use changes the judgement for a room of identical dimensions |
| 採光 daylight | Natural light entering a room through openings (Article 28 and Order Article 19) | [`light`](../reference/cli/light.md) measures the window-to-floor ratio. Covered semi-outdoor exposure gives a 0.7 window factor. The [schematic profile](../reference/validate/daylight.md) applies the one-seventh threshold. |
| 半屋外 semi-outdoor | A part open to the air but roofed or enclosed (a balcony, an external stair, a terrace) | **Derived, not declared.** A space with a region carrying an `open` or `air:1` boundary with the outside becomes one, drops out of the interior floor area, and is reported separately |
| 戸境壁 party wall | The wall between two dwellings | Written with the boundary's `spec` and `sound:` (acoustic grade) |
| 内廊下 interior corridor | A common corridor running inside the building | A `corridor`-typed space. It does not become semi-outdoor unless it faces the outside |
| 防火区画 fire compartment | A range subdivided to contain a fire | Carried by `fire:` (a fire rating) on the boundary and by the door assets (`fire:特定防火設備` and the like). Which compartment a room falls in is a key of the author's own, such as `fire.compartment:`. Whether a compartment is properly formed is not judged |
| バックヤード back of house | The operational part the public does not see | A `backyard`-typed space. Whether a common corridor can reach vertical circulation without passing through one is what `validate` looks at |

## Vertical circulation

| Term | Definition | How koyu treats it |
|---|---|---|
| 蹴上 riser | The height of one step | A directional stair uses `riser:` as a height limit. A [named flight](../reference/muro/vertical-circulation.md#named-flights-and-landings) uses `risers:` for the exact count. Koyu derives the height from the rise and count. |
| 踏面 tread | The depth of one step | Koyu divides the flight length into goings. On a return stair, `tread:` sets a target for sizing the landing. |
| 踊り場 landing | The flat part along a stair | A return stair uses the specified `landing:` depth or derives it. A named route uses a `landing` with a closed path. |
| 階段 stair | A route between levels | Use a [stair space](../reference/muro/vertical-circulation.md) for the run. |
| 折返し階段 return stair | A stair that turns through 180° | `form:return` on the space |
| 螺旋階段・らせん階段・ラセン階段・らせん状の階段・螺旋状の階段 spiral stair | A stair following a curve around a centre | Use [`stair:path` with a curved flight](../reference/muro/vertical-circulation.md#variable-width-and-spiral-stairs). |
| 直進階段 straight stair | A stair rising in one direction | Write no `form:` (the default) |
| 斜路 ramp | A sloped route, such as for vehicles | `ramp:E form:return slope:6` on the space. `slope:` **declares a limit**; the actual slope comes from the level difference over the derived going |
| エスカレーター escalator | A moving stair | `escalator:N` on the space. The connecting boundary is `type:stair` (passable) |
| 昇降機 lift | An elevator | `lift:1` on the space. The connecting boundary is `type:shaft` (not passable) — nobody walks a shaft, so as circulation it is a different question |
| コア core | The zone gathering stairs, lifts, lavatories and risers | A run of spaces. Begin the path `/B2..L19/` and every storey of it is written once |
| PS / EPS pipe and electrical risers | Vertical service shafts | `shaft`-typed spaces |

## Doors and openings

| Term | Definition | How koyu treats it |
|---|---|---|
| 建具 door or window as a product | The opening parts | The opening (`door` / `window`) and the `asset` holding its type |
| 窓 window | An opening without a passage | A [window](../reference/muro/window.md) belongs to a boundary. |
| 掃き出し窓 full-height window | A window reaching the floor | `window w:2600 h:2200 sill:0`. For a glazed assembly with passage, use a `door` for the walkable part and a separate window for fixed glazing. |
| 腰窓 sill window | A window starting at waist height | `window … sill:900` |
| 窓台・窓下端・窓の下端・窓の腰高 sill | The lower edge of a window opening | [`sill`](../reference/muro/window.md#default-sill-height) gives the height above the level in millimetres. |
| 開き勝手 hand of a door | The hinge side and the direction of swing | `hinge:` and `swing:` |
| 引き戸 sliding door | A door that slides sideways | `style:sliding` |
| 自動ドア automatic door | A door that opens by itself | `style:auto` |
| 防火戸 fire door | A door that closes to contain a fire | Written as `fire:` on the asset, and carried |

## Reading the numbers

Take the output of `site`.

```text
Site /site (敷地)
  Site area: declared 126.24 m2 / derived 126.24 m2
  Road: /out/road (南側道路) width 6000mm / frontage 10280mm
  Building footprint (horizontal projection, rough): 53.00 m2 → building coverage ratio 42%
  Total floor area: 92.75 m2 → floor area ratio 73.5%
```

- `declared` is the survey figure the writer put in `area:`; `derived` is what came out of the composition. When both a polygon and a declared area exist, `koyu.schematic.site.area` flags a difference of at least 0.05 m² from the unrounded polygon area.
- `width` is the width written in `road:`; `frontage` is the derived length of adjacency.
- The word `rough` is a disclaimer: the treatment of canopies and balconies does not reach the resolution of practice.

The `site` report measures the model. It does not apply legal limits or exemptions.

## Beyond this page

- The words of koyu — [glossary](../glossary.md)
- The list of validation rules — [validation](../reference/validate/index.md)
- The site question in detail — [koyu site](../reference/cli/site.md)
