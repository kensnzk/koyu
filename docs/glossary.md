---
title: Glossary
mode: reference
---

# Glossary

Use these terms to find the defining [muro rules](reference/muro/index.md), [derived geometry](reference/form/index.md) and [processor contracts](reference/index.md).

[Documentation search](reference/mcp/tools-documentation.md) accepts any name in a row.
The first column lists the phrases to search for in the English text.
The second gives abbreviations, alternative spellings and translations.
See [Japanese building terms](glossary/japanese-building-terms.md) for
local usage in the examples.

## The skeleton — what fixes position

| Term | Other names | Definition | More |
|---|---|---|---|
| grid | 通り芯, 通芯, 通り心, 通り軸, グリッド | A named coordinate on one axis. A list such as `grid X 0 3600 7200` defines X1, X2 and X3 in order. | [grid](reference/muro/grid.md) |
| grid line | 通り線, グリッド線 | One named axis position in a grid. | [grid](reference/muro/grid.md) |
| grid reference | 通り参照, 通り芯参照 | A grid line with an optional offset in millimetres, such as `X2`, `X2+600` or `Y3-150`. Site polygons and local detail views also accept numeric coordinates. | [positions](reference/muro/positions.md) |
| level, storey, story | レベル, 階 | A storey. It has a name and a floor level z, and optionally a base ceiling height `h` and a slab thickness `slab` | [level](reference/muro/level.md) |
| range declaration | 範囲宣言 | `level L4..L10 11000 pitch:3000` — levels in arithmetic progression declared on one line | [level](reference/muro/level.md) |
| span expansion, level span | スパン展開, 階範囲 | That when the **first segment** of a space path has the form `L3..L10`, it expands across the declared levels in z order. The mechanism for writing a typical floor once: `space`, `zone` and `boundary` all expand, and indented openings come along to every expansion | [level](reference/muro/level.md) |
| stack | 積層 | `stack ev L1..L11 type:shaft` — one declaration drawing a vertical boundary between the like-named spaces of every consecutive level pair | [stack](reference/muro/stack.md) |
| band | 帯 | `band X X1..X3 Y1..Y2` plus indented `space` lines — the notation that writes dimension and order rather than position, and lets position be derived. Expanded into ordinary spaces at parse time, surviving neither in the model nor in the canonical JSON | [band](reference/muro/band.md) |
| closed band | 閉じた帯 | A band where every member carries a dimension and their sum equals the width of the band. Using no `w:rest` is the default, and reconciling the sum catches a mistyped dimension | [band](reference/muro/band.md) |
| compass | 方位 | The primary grid uses N=+Y, E=+X, S=−Y and W=−X. [`azimuth`](reference/muro/origin.md#azimuth) gives the true bearing of +Y without changing those labels. | [orientation](reference/muro/orientation.md) |
| frame, grid frame, local frame | 通り芯の座標系, 局所座標系 | A [`frame`](reference/muro/grid.md#rotated-orthogonal-frames) defines local axes in the model. The optional survey `origin` and `azimuth` locate and orient the model on Earth. | [origin](reference/muro/origin.md) |
| wall centreline, wall centerline, wall centre line, wall center line | 壁芯, 壁心 | The reference line for room area and wall placement. In the default alignment, half the wall thickness `t` lies on each side. | [boundary](reference/muro/boundary.md) |

## Coordinates and regions

| Term | Other names | Definition in the reference |
|---|---|---|
| millimetre, millimeter, mm | — | [Model units](reference/muro/lines.md) |
| metre, meter | — | [Survey coordinates](reference/muro/origin.md) |
| square metre, square meter, m2, m² | — | [Floor areas](reference/cli/stats.md) |
| unit | 単位 | [lines](reference/muro/lines.md) |
| indentation | 字下げ, インデント | [lines](reference/muro/lines.md) |
| axis | 軸 | [grid](reference/muro/grid.md) |
| intersection | 交点 | [grid](reference/muro/grid.md) |
| offset | オフセット | [positions](reference/muro/positions.md) |
| region | 領域 | [positions](reference/muro/positions.md) |
| rectangle | 矩形, 長方形 | [positions](reference/muro/positions.md) |
| union | 和集合 | [positions](reference/muro/positions.md) |
| cell | セル | [space](reference/muro/space.md) |
| segment | 線分, セグメント | [paths](reference/muro/paths.md) |
| arc | 円弧 | [paths](reference/muro/paths.md) |
| cubic, cubic Bézier | 三次ベジェ曲線 | [paths](reference/muro/paths.md) |
| hole | 中抜き, 穴 | [space](reference/muro/space.md) |
| origin | 原点 | [origin](reference/muro/origin.md) |
| easting | 東距 | [origin](reference/muro/origin.md) |
| northing | 北距 | [origin](reference/muro/origin.md) |
| azimuth | 方位角 | [origin](reference/muro/origin.md) |
| true north | 真北 | [origin](reference/muro/origin.md) |
| grid north | 座標北 | [origin](reference/muro/origin.md) |
| polygon | 多角形, ポリゴン | [origin](reference/muro/origin.md) |
| coordinate reference system | CRS, 座標参照系 | [origin](reference/muro/origin.md) |

## Declarations

| Term | Other names | Definition in the reference |
|---|---|---|
| mode | モード | [Model mode](reference/muro/mode.md) |
| name | 名称 | [Names](reference/muro/lines.md) |
| area | 部分領域 | [Uncounted areas](reference/muro/area.md) |
| bottom | 下端 | [Surface limits](reference/muro/paths.md) |
| top | 上端 | [Surface limits](reference/muro/paths.md) |
| construction | 階段構造 | [Stair construction](reference/muro/vertical-circulation.md) |
| extend | 延長 | [Opening projections](reference/muro/detail.md#opening-projections) |
| face | 屋根面 | [Roof panels](reference/muro/roof.md) |
| group | グループ | [Detail instructions](reference/muro/detail.md) |
| let | 局所変数 | [Detail instructions](reference/muro/detail.md) |
| lining | 天井仕上げ層 | [Surfaces](reference/muro/paths.md) |
| match | 照合 | [Detail instructions](reference/muro/detail.md) |
| outline | 輪郭 | [Roof outlines](reference/muro/roof.md) |
| trim | 軒先処理 | [Surfaces](reference/muro/paths.md) |
| use | 部品参照 | [Reusing parts](reference/muro/detail.md) |

## The elements — what is written

| Term | Other names | Definition | More |
|---|---|---|---|
| space | 空間, スペース | A named path with an optional use label and an optional region, such as a union of rectangles, a grid cell or a closed path. | [space](reference/muro/space.md) |
| path | パス | An identifier such as `/L1/A/ldk`. A path prefix selects the members of a zone. For a space, `level:` takes precedence over a declared level named by the first path segment. | [space](reference/muro/space.md) |
| type | 型 | An optional use label after the space path, such as `office`, `stair` or `parking`. It can appear on a plan or select a group for aggregation or validation. State `outside:`, `void:` and `daylight:` explicitly. | [space](reference/muro/space.md) |
| exterior, outside | 外部, 屋外 | A space marked `outside:1`. It may omit its region. Add `road:<width>` in millimetres to represent a road. | [space](reference/muro/space.md) |
| void | 吹き抜け, 吹抜け, 吹抜 | A space marked `void:1` has no floor and contributes no floor area. A vertical boundary with `type:void` connects levels without allowing passage. | [boundary](reference/muro/boundary.md) |
| boundary | 境界 | A relation between two spaces. Shared edges supply wall segments. A line or path can specify the boundary geometry. | [boundary](reference/muro/boundary.md) |
| boundary kind | 境界種別 | The word that states only the topology of the relation. Horizontally `wall` / `open`; vertically `stair` / `shaft` / `void` | [boundary](reference/muro/boundary.md) |
| opening | 開口, 開口部 | A `door` or `window` indented under a boundary. A door allows passage. A window can contribute to daylight. The placement, asset or bound detail supplies the width. | [door](reference/muro/door.md) / [window](reference/muro/window.md) |
| asset | アセット | A named reusable definition. Door and window assets supply defaults to openings; component assets supply fixed plan dimensions and an external SVG to a named area. It is not a fourth element and does not create geometry by itself | [asset](reference/muro/asset.md) |
| zone | ゾーン | A **counted** aggregation with no geometry, bundling the spaces beneath it by path prefix. Make the parent one of these when you want children that have regions | [zone](reference/muro/zone.md) |
| uncounted subdivision | 数えない分節 | A division that affects neither area, room count, graph, nor passage. `area` is a region inside a space and may also host one component; `seg` is an interval along a boundary | [area](reference/muro/area.md) / [seg](reference/muro/boundary.md#seg) |
| site polygon, site outline | 敷地形状, 敷地外形 | `polygon /site x,y x,y …` gives the site outline in model coordinates, in millimetres. | [polygon](reference/muro/origin.md#polygon) |
| line | 線 | A declaration subordinate to a boundary that makes it follow a straight line drawn in grid references. Diagonals are written this way, and no vertex coordinate appears in the source | [line](reference/muro/line.md) |
| column | 柱 | `column 900 B2..L6` places an array at eligible grid intersections. `x:` and `y:` restrict the array. `at:` selects an explicit centre. | [column](reference/muro/column.md) |
| uid, persistent identifier | 永続識別子 | An opaque persistent identity token attached to a space or a zone. Unique across the whole model and never derived from the path. **It exists for joining against an external register across a rename**; references inside the repository stay on paths. Those two are the closed list of what can carry one, and generation is random | [identity](reference/identity.md) |

## Areas and ratios

| Term | Other names | Definition | More |
|---|---|---|---|
| floor area | 床面積 | Area measured on a level. | [Area totals](reference/cli/stats.md) |
| gross floor area, total floor area | GFA, 延べ面積, 延面積, 延べ床面積, 延床面積 | Sum of interior floor areas across storeys. `stats` reports `Total` and `site` reports `Total floor area`. | [Included spaces](reference/cli/stats.md) |
| site area | 敷地面積 | The declared area or the area derived from the site polygon or model. | [Site measurements](reference/cli/site.md) |
| building footprint, building footprint area | 建築面積 | The horizontal projection used by `site`. The treatment of canopies and balconies is approximate. | [Site measurements](reference/cli/site.md) |
| building coverage ratio | BCR, 建蔽率, 建ぺい率 | Building footprint divided by site area. | [Site measurements](reference/cli/site.md) |
| floor area ratio | FAR, 容積率 | Total floor area divided by site area. | [Site measurements](reference/cli/site.md) |

The ratios use the declared site area when present and the derived area
otherwise. They report model quantities without applying local limits or exemptions.

## Height and section

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| floor level | FL, 床レベル, 床面高さ | The finished floor height of a storey | The second positional of `level L2 4000` |
| floor-to-floor height, storey height, story height | 階高 | From the FL of one storey to the FL of the one above | `levels` reports the difference between consecutive `z` values as `storey height`. A level range can specify the interval with `pitch:`. |
| ceiling height | 天井高, 天井高さ | From finished floor to finished ceiling | `h:` on a `level`. It can be overridden per space |
| slab thickness | 床組み厚, 床厚, スラブ厚 | Thickness assigned to the floor assembly | `slab:` on a level. For an ordinary room below that level, `check` compares the slab thickness plus the effective ceiling height with the storey height. |
| plenum | 天井懐, 懐 | The space above the ceiling | Never written. Floor-to-floor minus ceiling height minus the slab above appears in `levels` as `left over` |
| section stack-up | 矩計 | The drawing that cuts the building vertically and traces the heights of each part | The textual section that `levels` prints |
| typical floor, typical storey, typical story | 基準階 | A storey whose plan repeats | Begin the path `/L3..L10/` and write it once |
| exception floor | 例外階 | A storey that differs from the typical floor | Write only the difference, in a separate layer |
| basement storey, basement | 地下階 | A storey below ground level | `level B1 -3700 … underground:1`. **Never inferred from a negative z** — it is a declaration |

## Vertical circulation

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| vertical circulation | 縦動線, 垂直動線 | Connections between levels | See [vertical circulation](reference/muro/vertical-circulation.md). |
| flight | 階段の一走り | A continuous stair run | [Named flights](reference/muro/vertical-circulation.md#named-flights-and-landings) follow a path. |
| handrail | 手すり, 手摺 | A rail along a stair | See [stair construction](reference/muro/vertical-circulation.md). |
| slope | 勾配 | Rise relative to horizontal distance | See [vertical runs](reference/form/vertical-runs.md). |
| riser | 蹴上, 蹴上げ | The height of one step | A directional stair uses `riser:` as a height limit. A [named flight](reference/muro/vertical-circulation.md#named-flights-and-landings) uses `risers:` for the exact count. Koyu derives the height from the rise and count. |
| tread | 踏面 | The depth of one step | Koyu divides the flight length into goings. On a return stair, `tread:` sets a target for sizing the landing. |
| landing | 踊り場, 踊場 | The flat part along a stair | A return stair uses the specified `landing:` depth or derives it. A named route uses a `landing` with a closed path. |
| stair, staircase | 階段 | A route between levels | Use a [stair space](reference/muro/vertical-circulation.md) for the run. |
| return stair | 折返し階段, 折り返し階段 | A stair that turns through 180° | `form:return` on the space |
| spiral | 螺旋, らせん | A path that winds around a centre | [Curved flights](reference/muro/vertical-circulation.md#variable-width-and-spiral-stairs). |
| spiral stair, spiral staircase | 螺旋階段, らせん階段 | A stair following a curve around a centre | Use [`stair:path` with a curved flight](reference/muro/vertical-circulation.md#variable-width-and-spiral-stairs). |
| straight stair, straight run | 直進階段 | A stair rising in one direction | Write no `form:` (the default) |
| ramp | 斜路, スロープ | A sloped route, such as for vehicles | `ramp:E form:return slope:6` on the space. `slope:` **declares a limit**; the actual slope comes from the level difference over the derived going |
| escalator | エスカレーター | A moving stair | `escalator:N` on the space. The connecting boundary is `type:stair` (passable) |
| lift, elevator | エレベーター, エレベータ, 昇降機 | An elevator | `lift:1` on the space. The connecting boundary is `type:shaft` (not passable) — nobody walks a shaft, so as circulation it is a different question |
| core | コア | The zone gathering stairs, lifts, lavatories and risers | A run of spaces. Begin the path `/B2..L19/` and every storey of it is written once |
| pipe shaft | PS, パイプシャフト | A vertical service space for pipes | A `shaft`-typed space. |
| electrical shaft | EPS, 電気シャフト | A vertical service space for wiring | A `shaft`-typed space. |

## Doors and openings

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| joinery | 建具 | The opening parts | The opening (`door` / `window`) and the `asset` holding its type |
| door | 扉, ドア | A passage in a boundary | [Door dimensions](reference/muro/door.md) |
| hinge | 吊元, 吊り元 | The jamb carrying the hinge | [Hinge position](reference/muro/door.md) |
| swing | 開き方向 | The side the door opens toward | [Swing direction](reference/muro/door.md) |
| window | 窓 | An opening without a passage | A [window](reference/muro/window.md) belongs to a boundary. |
| full-height window | 掃き出し窓 | A window reaching the floor | `window w:2600 h:2200 sill:0`. For a glazed assembly with passage, use a `door` for the walkable part and a separate window for fixed glazing. |
| sill window | 腰窓 | A window starting at waist height | `window … sill:900` |
| sill | 窓台, 窓下端, 窓の下端, 窓の腰高 | The lower edge of a window opening | [`sill`](reference/muro/window.md#default-sill-height) gives the height above the level in millimetres. |
| door handing | 開き勝手, 吊り勝手 | The hinge side and the direction of swing | `hinge:` and `swing:` |
| sliding door | 引き戸 | A door that slides sideways | `style:sliding` |
| automatic door | 自動ドア | A door that opens by itself | `style:auto` |
| fire door | 防火戸 | A door that closes to contain a fire | Written as `fire:` on the asset, and carried |

## Details and geometry

| Term | Other names | Definition in the reference |
|---|---|---|
| detail | 詳細, ディテール | [detail](reference/muro/detail.md) |
| part | 部品, パーツ | [detail](reference/muro/detail.md) |
| attachment, attach | 取付, 取り付け | [detail](reference/muro/detail.md) |
| binding, bind | 寸法拘束 | [detail](reference/muro/detail.md) |
| projection | 投影 | [detail](reference/muro/detail.md) |
| host | 取付先, ホスト | [detail](reference/muro/detail.md) |
| replacement, replace | 置換 | [detail](reference/muro/detail.md) |
| component | コンポーネント | [area](reference/muro/area.md) |
| seg | 区間 | [boundary](reference/muro/boundary.md) |
| shaft | シャフト | [boundary](reference/muro/boundary.md) |
| fitted storey | 変形階 | [paths](reference/muro/paths.md) |
| surface | 曲面 | [paths](reference/muro/paths.md) |
| panel | パネル | [roof](reference/muro/roof.md) |
| tolerance | 許容差 | [roof](reference/muro/roof.md) |
| solid | 立体, ソリッド | [form](reference/form/index.md) |
| vertex | 頂点 | [form](reference/form/index.md) |
| volume | 体積 | [form](reference/form/index.md) |
| projected area | 投影面積 | [form](reference/form/index.md) |
| scene | シーン | [form](reference/form/index.md) |
| cut height | 切断高さ | [plan](reference/form/plan.md) |
| cut plane | 切断面 | [section](reference/form/section.md) |
| perimeter | 外周 | [boundaries](reference/form/boundaries.md) |
| collinear | 同一直線上 | [boundaries](reference/form/boundaries.md) |

## Grids, spaces and drawings

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| rotated | 回転, 斜め | A grid at an angle to the primary grid | A [rotated frame](reference/muro/grid.md#rotated-orthogonal-frames) keeps its axes perpendicular. For an oblique intersection within a single grid, see [inclined Y lines](reference/muro/grid.md#inclining-the-y-grid-family). |
| spatial mode | 空間モード | A model with undecided walls and openings | Declare [`mode spatial`](reference/muro/mode.md) in the entry file. |
| unresolved boundary, unwritten boundary | 未決境界, 未決の境界, 未確定境界, 未確定の境界, 未解決境界, 未解決の境界 | A face whose treatment remains undecided | [Spatial mode](reference/muro/mode.md#unwritten-boundaries) lists the face in `Form.unresolved`. |
| drawing | 図面 | A view or schedule on a sheet | The [drawing entry](reference/drawing.md#drawing-entries-and-reusable-frames) specifies the drawing version separately from the building version. |
| roof plan | 屋根図, 屋根伏図, 屋根伏せ図 | A view from above the roofs | [`roof`](reference/drawing.md#drawing-definitions) selects all levels or a single level. |
| crop | 切り抜き, 切り抜く, 切り出し, 切り出す, トリミング, 切り取り, 切り取る | A rectangular limit on a view | [`crop`](reference/drawing.md#dimensions-selection-and-references) takes increasing bounds in millimetres. |

## Sheets and views

| Term | Other names | Definition in the reference |
|---|---|---|
| sheet | 図面シート, シート | [drawing](reference/drawing.md) |
| drawing frame, sheet frame | 図枠 | [drawing](reference/drawing.md) |
| drawing number | 図番, 図面番号 | [drawing](reference/drawing.md) |
| revision | 改訂, 改訂履歴 | [drawing](reference/drawing.md) |
| scale | 縮尺 | [drawing](reference/drawing.md) |
| annotation | 注記 | [drawing](reference/drawing.md) |
| dimension | 寸法 | [drawing](reference/drawing.md) |
| viewport | ビューポート | [drawing](reference/drawing.md) |
| plan, floor plan | 平面図 | [drawing](reference/drawing.md) |
| section, building section | 断面図 | [drawing](reference/drawing.md) |
| elevation | 立面図 | [drawing](reference/drawing.md) |
| interior elevation, interior view | 展開図 | [drawing](reference/drawing.md) |
| ceiling plan, reflected ceiling plan | RCP, 天井伏図, 天井伏せ図 | [drawing](reference/drawing.md) |
| site plan | 配置図 | [drawing](reference/drawing.md) |
| opening schedule | 建具表 | [drawing](reference/drawing.md) |
| stair views | 階段図 | [drawing](reference/drawing.md) |
| detail drawing, local detail | 詳細図 | [drawing](reference/drawing.md) |
| finishes | 仕上表, 仕上げ表 | [drawing](reference/drawing.md) |
| hatch, hatching | ハッチング | [drawing](reference/drawing.md) |
| axonometric, axo | アクソメ, 軸測図 | [axo](reference/cli/axo.md) |
| PDF, Portable Document Format | — | [sheet](reference/cli/sheet.md) |

## Drawing lists and labels

| Term | Other names | Definition in the reference |
|---|---|---|
| index, sheet index | 図面リスト | [Drawing definitions](reference/drawing.md#drawing-definitions) |
| parts | 部品表 | [Drawing definitions](reference/drawing.md#drawing-definitions) |
| areas | 面積表 | [Drawing definitions](reference/drawing.md#drawing-definitions) |
| background | 背景 | [Drawing frames](reference/drawing.md) |
| field | フィールド | [Drawing frames](reference/drawing.md) |
| info | 図面共通情報 | [Drawing frames](reference/drawing.md) |
| label | ラベル | [Drawing frames](reference/drawing.md) |
| language | 言語 | [Sheet language](reference/drawing.md) |
| source | 建物ソース | [Drawing entries](reference/drawing.md) |
| text | 文字 | [Sheet annotations](reference/drawing.md) |
| note | 引出線注記 | [Sheet annotations](reference/drawing.md) |

## Walls, structural members and roofs

| Term | Other names | Definition in the reference |
|---|---|---|
| wall | 壁 | [boundary](reference/muro/boundary.md) |
| wall thickness | 壁厚, 壁の厚さ, 壁の厚み | [Wall dimensions](reference/form/bodies.md#wall-thickness-and-z-range) |
| exterior wall, external wall | 外壁 | [boundaries](reference/form/boundaries.md) |
| interior wall, internal wall | 内壁 | [boundaries](reference/form/boundaries.md) |
| beam | 梁 | [members](reference/muro/members.md) |
| foundation | 基礎 | [members](reference/muro/members.md) |
| pad foundation | 独立基礎 | [members](reference/muro/members.md) |
| strip foundation | 布基礎 | [members](reference/muro/members.md) |
| mat foundation, raft foundation | べた基礎 | [members](reference/muro/members.md) |
| floor | 床 | [level](reference/muro/level.md) |
| slab | スラブ | [level](reference/muro/level.md) |
| ceiling | 天井 | [level](reference/muro/level.md) |
| roof | 屋根 | [roof](reference/muro/roof.md) |
| canopy | 庇, ひさし | [roof](reference/muro/roof.md) |
| eave | 軒 | [roof](reference/muro/roof.md) |
| ridge | 棟 | [roof](reference/muro/roof.md) |
| gable | 切妻, 切妻屋根 | [roof](reference/muro/roof.md) |
| flat roof | 陸屋根 | [roof](reference/muro/roof.md) |
| roof slope, roof pitch | 屋根勾配 | [roof](reference/muro/roof.md) |

## Attributes — the three tiers

**Every attribute key is either in the ledger or carries a namespace.** A key that is in neither is diagnostic ATT03 (an error). The boundary exists to keep "not looked at" distinct from "looked at and fine".

| Term | Other names | Definition | More |
|---|---|---|---|
| structural tier, structural key | 構造層 | Structural keys become fields when the file is parsed. For example, a boundary thickness must be numeric. | [Attribute tiers](reference/muro/attributes.md#the-three-tiers) |
| interpreted tier, interpreted value | 解釈層 | The processor uses values such as `daylight` and `site` and checks their allowed values. | [Attribute tiers](reference/muro/attributes.md#the-three-tiers) |
| carry tier, carried value | 運搬層 | The processor preserves values such as `spec`, `fire` and `sound` without assigning them a meaning. | [Attribute tiers](reference/muro/attributes.md#the-three-tiers) |
| namespace | 名前空間 | An application key such as `acme.sensor` or `bems.temp` starts with a lowercase letter. Use lowercase letters, digits, hyphens and underscores in at least two nonempty segments separated by dots. | [attributes](reference/muro/attributes.md) |
| the `spec` vocabulary | — | The carry-tier key holding the name of a thing (RC, LGS, railing, curtain wall…). The tools do not interpret it | [attributes](reference/muro/attributes.md) |
| `air` | — | `air:1` = something is there but it blocks neither outside air nor light (a railing, a fence, a balustrade). It affects the derivation of semi-outdoor, the daylight coefficient, and thin-line drawing | [attributes](reference/muro/attributes.md) |
| `edge` | — | Selects a face by direction. Read it from the first space when both have regions, or from the only space with a region. A single opening needs a unique segment. | [boundary](reference/muro/boundary.md) |
| `daylight` | — | The declaration of whether a space joins the daylight population. `daylight:1` is in scope, `daylight:0` is out. **It is never inferred from the type** | [daylight](reference/validate/daylight.md) |

## Derived properties — what is not written

| Term | Other names | Definition | More |
|---|---|---|---|
| derivation | 導出 | Something determined mechanically and **uniquely** from the authored composition (wall segments, areas, adjacency, semi-outdoor, passability). Absent from the source | [form](reference/form/index.md) |
| generation | 生成 | Something *not* uniquely determined. The plan drawing is one, and that several drawings come from one composition is not a defect | [plan](reference/form/plan.md) |
| shared edge | 共有辺 | A common length along the outlines of two regions on the same level. A corner alone has zero length. | [boundaries](reference/form/boundaries.md) |
| default boundary | 既定境界 | In building mode a wall closes an undeclared contact between touching spaces and each unassigned exterior run. These walls have no openings and are absent from canonical JSON. Spatial mode leaves those contacts unresolved. | [defaults](reference/muro/defaults.md) |
| vertical adjacency | 垂直の隣接 | Overlap in plan on consecutive levels. Only a `type:stair` boundary permits passage between them. Floor geometry depends on the level’s `slab:` and the space. | [vertical runs](reference/form/vertical-runs.md) |
| semi-outdoor | 半屋外, 半外部 | A space with a region that carries an `open` or `air:1` boundary with the outside. **Derived rather than declared**; not counted in the interior floor area but reported separately. Balconies, external stairs and terraces become this | [regions](reference/form/regions.md) |
| covered above | 庇下 | A region overlaps another space on a higher level. Daylight measurement uses a factor of 0.7 through such a semi-outdoor space. The overlap test reads spaces, independently of roof declarations. | [regions](reference/form/regions.md) |
| passability | 通行可能性 | A `wall` is passable only with a door, `open` and `stair` are always passable, and `shaft` and `void` never are. `air:1` is about shielding, not passage | [boundaries](reference/form/boundaries.md) |
| height invariant | 高さの不変量 | For an ordinary room with a known ceiling height and upper slab, their combined height must fit the storey. HGT01 reports conflicts. A void above the room can allow a taller ceiling. | [height diagnostics](reference/diagnostics/hgt.md) |
| interior floor area, indoor floor area | 屋内床面積 | The sum of indoor areas measured to wall centrelines. A counted space has a region and level. `outside:1`, `void:1` and semi-outdoor spaces are excluded. | [stats](reference/cli/stats.md) |
| drawn line effect | 切断結果 | For a boundary carrying a `line`, what that line actually did. `"cut"` means it cut the region, `"nothing"` means it cut nothing, `"undetermined"` means it could not be settled | [boundaries](reference/form/boundaries.md) |

## Files and versions

| Term | Other names | Definition | More |
|---|---|---|---|
| author format, muro file | 建物ファイル | The textual source format that people and LLMs read and write. One line is one sentence, and indentation expresses subordination | [notation](reference/muro/index.md) |
| composition | 合成 | `import ./L1.muro` — loading a layer by a path relative to the file that wrote it. Double imports and cycles are idempotent | [import](reference/muro/import.md) |
| layer | レイヤー | One file taking part in composition. It is the unit of division of labour, and **layers have strength** — a layer read later is stronger. Collisions (duplicate paths, asset names or grids) become build errors carrying provenance. Nothing is ever silently overwritten | [composition](reference/muro/composition.md) |
| base layer | 基底レイヤー | Composition starts here. Only the entry may set the language version and `mode spatial`. Other layers can supply `name`, `unit mm`, `grid` and `level`. Define grids and levels before use. | [declaration rules](reference/muro/import.md#what-is-declared-exactly-once) |
| `over` / `drop` | — | The forms by which a stronger layer overrides (`over`) or withdraws (`drop`) a declaration from a weaker one. Refused when the name does not resolve to exactly one target | [over / drop](reference/muro/over-drop.md) |
| provenance | 出所, 出典 | The position a diagnostic points at, expressed as the name of a layer that took part in composition and a line number | [reading diagnostics](reference/diagnostics/reading.md) |
| language version | 言語版 | `muro 1.5` — the version of the semantics of the notation, written once in the base layer. **Omitted, the file is read as `1.1` — and always will be.** The word is `muro` from 1.2 and `koyu` at 1.1 and earlier | [version](reference/muro/version.md) |
| format version | 形式版 | The version of the spelling of the canonical JSON (the `format` field). It moves independently of the language version | [machine format](reference/json/index.md) |
| canonical JSON | 正準JSON, 正規化JSON | The machine format emitted by `koyu json`. **Byte-identical for the same composition every time**, with keys in ascending code-point order and text NFC-normalised. It holds **only what was written** — derived artifacts such as default boundaries never appear. It is the ground for diffs, hashes and external connections | [machine format](reference/json/index.md) |
| semantic diff | 意味差分 | `koyu diff` compares composed models. It ignores formatting and uses `uid` to match renames. A bare wall can match its implicit counterpart in building mode. In spatial mode removing the wall leaves an unresolved face. Order can matter, for example for coincident column arrays. | [diff](reference/cli/diff.md) |

## Creating and saving files

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| muro version | バージョン, 版 | The language version to declare in a new building file | See the [muro version line](reference/muro/version.md). |
| write_layer | レイヤー書き込み, レイヤー保存 | Replacing a layer through MCP | [`write_layer`](reference/mcp/tools-write.md#write_layer) returns `written` to indicate whether it saved the replacement. |

## File operations

| Term | Other names | Definition in the reference |
|---|---|---|
| building name | 建物名 | [lines](reference/muro/lines.md) |
| comment | コメント | [lines](reference/muro/lines.md) |
| import | 読み込み, インポート | [import](reference/muro/import.md) |
| relative path | 相対パス | [import](reference/muro/import.md) |
| layer strength | レイヤーの強さ, レイヤー優先順位 | [composition](reference/muro/composition.md) |
| override | 上書き指定 | [over drop](reference/muro/over-drop.md) |
| drop | 削除 | [over drop](reference/muro/over-drop.md) |
| rename | 改名, 名称変更 | [identity](reference/identity.md) |
| diff | 差分 | [diff](reference/cli/diff.md) |
| migrate, migration | 移行 | [migrate](reference/cli/migrate.md) |
| attribute | 属性 | [attributes](reference/muro/attributes.md) |
| inheritance | 継承 | [attributes](reference/muro/attributes.md) |
| default | 既定値, デフォルト | [defaults](reference/muro/defaults.md) |
| schema | スキーマ | [schema](reference/json/schema.md) |

## Checking and questions

`check` tests the composition, `validate` assesses rules and drawing tools render the derived geometry.

| Term | Other names | Definition | More |
|---|---|---|---|
| diagnostic | 診断 | The primary form of `check`. One structured item consisting of `code`, `severity`, `message`, provenance, target paths and related positions | [diagnostics](reference/diagnostics/index.md) |
| diagnostic code | 診断コード | An identifier with a fixed severity, such as BND04. Read it in `koyu check --json`. The human-readable `check` message omits the code. | [diagnostics](reference/diagnostics/index.md) |
| error | エラー | A structural inconsistency. | [check](reference/cli/check.md) |
| warning | 警告 | A diagnostic that fails the check only with `--strict`. | [check](reference/cli/check.md) |
| finding | 判定 | The primary form of `validate`, consisting of `rule`, `level`, `message` and provenance. **It is a different type from a diagnostic** — being impossible to confuse is what this type is for | [validation](reference/validate/index.md) |
| validation rule | 評価規則, 評価ルール | A name such as `koyu.schematic.site.escape`. Its `level` is one of `violation` (it was not met) or `caution` (it is suspect). **That is architectural weight**, not a way the composition is broken | [validation](reference/validate/index.md) |
| question | 問い | A different reading of the same description. `doors` (circulation) / `stats` (area) / `light` (daylight) / `site` / `levels` (section stack-up) / `runs` (risers and slope) / `graph` (adjacency) | [CLI](reference/cli/index.md) |
| unreachable | 到達不能 | The state where `doors` finds no route through the space graph. **It happens with a green `check`** — a wall with no door cannot be passed, so a building that declares not one door stays green while being perfectly sealed | [access](reference/validate/access.md) |
| daylight | 採光 | `light` measures effective window area and floor area for rooms marked `daylight:1`. Covered semi-outdoor exposure has a factor of 0.7. The schematic profile compares effective window area with one seventh of the floor area. | [daylight](reference/validate/daylight.md) |
| road frontage, frontage | 接道, 接道長, 接道長さ | Sum of the boundary segment lengths between spaces under the selected site zone and a road marked `outside:1` and `road:<width>`. The path under the zone determines which contacts count. The schematic profile checks each road against 2000 mm. | [site](reference/validate/site.md) |
| MCP server | MCPサーバー, MCPサーバ | `koyu-mcp` exposes the installed documentation, building operations and drawing tools over stdio. | [MCP](reference/mcp/index.md) |
| public surface, public API | 公開面, 公開API | The set of names written down as the TypeScript API | [API](reference/api/index.md) |

## Support and evaluation

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| unsupported | 未対応, 非対応 | A restriction stated in the specification | A [search miss](reference/mcp/tools-documentation.md#sources) alone does not establish a restriction. |
| indeterminate | 未評価, 判定不能 | An assessment could not decide a rule or a subject | Inspect [rules and outcomes](reference/mcp/tools-verify.md#states) separately. |

## Reports and interfaces

| Term | Other names | Definition in the reference |
|---|---|---|
| CLI, command line interface | コマンドライン | [Commands](reference/cli/index.md) |
| API, application programming interface | — | [TypeScript API](reference/api/index.md) |
| MCP, Model Context Protocol | — | [MCP tools](reference/mcp/index.md) |
| SVG, Scalable Vector Graphics | — | [Drawing output](reference/cli/plan.md) |
| JSON, JavaScript Object Notation | — | [JSON output](reference/json/index.md) |
| check | 整合性検査 | [check](reference/cli/check.md) |
| validate, validation | 建築評価 | [validate](reference/cli/validate.md) |
| stats, statistics | 集計 | [stats](reference/cli/stats.md) |
| graph | 隣接グラフ | [graph](reference/cli/graph.md) |
| route | 経路 | [doors](reference/cli/doors.md) |
| exit code, exit status | 終了コード | [cli](reference/cli/index.md) |
| severity | 重大度 | [reading](reference/diagnostics/reading.md) |
| profile | 評価プロファイル | [validate](reference/validate/index.md) |
| violation | 違反 | [validate](reference/validate/index.md) |
| caution | 注意 | [validate](reference/validate/index.md) |
| assessment | 評価 | [validate](reference/validate/index.md) |
| outcome | 評価結果 | [validate](reference/validate/index.md) |
| access | 到達性 | [access](reference/validate/access.md) |
| collision | 衝突, 干渉 | [column](reference/validate/column.md) |
| effective window area | 有効窓面積, 有効採光面積 | [daylight](reference/validate/daylight.md) |
| stdio, standard input and output | 標準入出力 | [protocol](reference/mcp/protocol.md) |
| tool error | ツールエラー | [protocol](reference/mcp/protocol.md) |
| documentation | ドキュメント, 仕様書 | [tools documentation](reference/mcp/tools-documentation.md) |
| search_documentation | 文書検索, ドキュメント検索 | [tools documentation](reference/mcp/tools-documentation.md) |
| get_documentation | 本文取得 | [tools documentation](reference/mcp/tools-documentation.md) |

## Neighbouring words (outside koyu)

| Term | Other names | Definition |
|---|---|---|
| BIM, building information modelling, building information modeling | — | Building information modelling. A model combines geometry and descriptive data for a building. |
| IFC, Industry Foundation Classes | — | buildingSMART's open standard for exchanging building information. STEP Physical Files refer to entities by local numbers, which can change on export. |
| IfcSpace | — | The IFC entity for a room or a region. It exists in the standard, but on many projects it is treated as secondary information derived from what the elements happen to enclose |
| IFC5 / IFCX | — | The next-generation standard under development and its JSON form. It adopts text and composition, but what it carries is still the ontology of a building as an object |
| OpenUSD | — | A framework for scene description. koyu borrows only mechanism from it — the path namespace, and the non-destructive layering of overrides |

See [koyu measured against IFC](examples/vs-ifc.md) for a comparison.
