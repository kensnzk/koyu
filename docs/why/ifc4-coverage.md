---
title: IFC4 coverage
mode: explanation
---

# IFC4 coverage

The table compares IFC concepts with what a muro building can represent. It describes the model, independently of what an IFC writer exports. See [Scope](../reference/scope.md) for the contract and [conversion limits](../reference/scope.md#limits).

If the terminology is unfamiliar, read [BIM, IFC and USD basics](vs-ifc.md#ifc) first.

| Symbol | Meaning |
|---|---|
| **●** | covered — writable, or derived |
| **◐** | part of the concept is represented |
| **—** | no corresponding declaration or calculation |

## The shape of the schema

Koyu derives building geometry from grid references, dimensions, outlines and panels. Read the spatial structure and boundaries first. They determine which elements are shared and where the processor places them.

## A. Spatial structure

| IFC | State | In koyu |
|---|---|---|
| `IfcProject` / `IfcBuilding` / `IfcBuildingStorey` | ● | the `name` declaration, the path hierarchy, [`level`](../reference/muro/level.md) (z / h / slab, level spans). The section stack-up is `koyu levels` |
| `IfcSpace` | ● | A [`space`](../reference/muro/space.md) declares a region or a named endpoint for boundaries. |
| `IfcSpatialZone` / `IfcZone` | ● | A [`zone`](../reference/muro/zone.md) groups spaces by path prefix. For a group spanning storeys, use `level:` on each member space. |
| `IfcSite` | ◐ | `zone /site site:1`, spaces at grade and an optional [`polygon`](../reference/muro/origin.md#polygon) define the site. [`koyu site`](../reference/cli/site.md) derives frontage, coverage ratio and floor area ratio. |
| `IfcExternalSpatialElement` | ● | Use `space /out outside:1` or name several spaces with `outside:1`. Supply road width with `road:`. |
| `IfcRelAggregates` | ● | the path hierarchy itself ([Paths and area aggregation](paths.md)) |

## B. Space boundaries

| IFC | State | In koyu |
|---|---|---|
| `IfcRelSpaceBoundary` (PHYSICAL / VIRTUAL) | ● | A [`boundary`](../reference/muro/boundary.md) connects two spaces. Its horizontal type is `wall` or `open`. |
| the same (INTERNAL / EXTERNAL) | ● | `outside:1` identifies an exterior endpoint. A space with a region that meets the outside across an `open` or `air:1` boundary is semi-outdoor. |
| 2nd-level boundaries (thermal granularity) | — | Koyu does not calculate thermal subdivisions. |

## C. Building elements

| IFC | State | In koyu |
|---|---|---|
| `IfcWall` / `IfcWallStandardCase` | ● | A boundary holds wall thickness `t:` and optional labels `spec:`, `fire:` and `sound:`. Its location follows the spaces or a [written line](../reference/muro/line.md). |
| `IfcRailing` | ◐ | `spec:Railing air:1 h:1100` describes a permeable boundary 1100 mm high. The specification is a label. |
| `IfcSlab` (floor) | ● | `slab:` sets the floor thickness on a level. A `void:1` space has no floor. A bounded `outside:1` space gets a slab only within an [`area`](../reference/muro/area.md) with `floor-z:`. |
| `IfcSlab.ROOF` / `IfcRoof` | ◐ | [Roofs and canopies](../reference/muro/roof.md) can have a grid-relative eave outline, typed geometry or surveyed planar faces. Building mode also derives flat roof slabs over exposed areas. |
| `IfcDoor` / `IfcWindow` | ● | [`door`](../reference/muro/door.md) and [`window`](../reference/muro/window.md) use `w:`, `h:` and `sill:` for dimensions and height above the floor. Use `edge:` to select a segment, then a centre ratio (`at:0.5`) or an end gap (`from-start:` or `from-end:`). Grid positions such as `at:X2+450` belong to [earlier versions](../reference/muro/version.md). Koyu checks overruns and overlaps. [Assets](../reference/muro/asset.md) reuse types. `style:` covers leaf counts, sliding arrangements, automatic entrances, gates and window operations. `hinge:` and `swing:` set handing and swing. `fire:` carries a label. |
| `IfcOpeningElement` / `IfcRelVoidsElement` / `IfcRelFillsElement` | ● | Indent the opening under the boundary. [Wall runs](plan-is-not-a-section.md) divide at openings. |
| `IfcStair` / `IfcStairFlight` / `IfcRamp` | ● | [Vertical circulation](../reference/muro/vertical-circulation.md) combines a vertical boundary with a device on a space (`stair:N`, `ramp:N`, `escalator:N` or `lift:1`). Directional stairs derive steps from the rise, enclosure and run settings. A `stair:path` instead defines named flights with explicit `risers:` and optional landings. Validation rules include `koyu.schematic.stair.proportion`, `koyu.schematic.ramp.declared-slope` and `koyu.schematic.escalator.usual-slope`. |
| `IfcColumn` | ● | A [column](../reference/muro/column.md) uses either floor-supported grid intersections or one explicit grid-relative centre across storeys, with optional changes in section. Door overlap uses the resolved position. |
| `IfcBeam` | ◐ | A [horizontal rectangular beam](../reference/muro/members.md) has two grid-relative endpoints, a section and a top elevation. |
| `IfcFooting` / `IfcSlab.BASESLAB` | ◐ | [Pad, strip and mat foundations](../reference/muro/members.md) have a footprint, a top elevation and a thickness. |
| `IfcMember` | — | General structural members, such as inclined braces, have no dedicated declaration. |
| `IfcCurtainWall` | ◐ | A [window](../reference/muro/window.md) with `style:curtain-wall panels:4` shows four equal panels in plan. A `spec:` label alone supplies no panel divisions. |
| `IfcCovering` (finishes) | ◐ | `floor:` labels a finish. An [`area`](../reference/muro/area.md) records a local finish or uses `floor-z:` or `ceiling-z:` for surface heights and profiles. `ceiling:0` suppresses a ceiling. [Details](../reference/muro/detail.md) can supply local sections. |
| `IfcBuildingElementProxy` | ◐ | Space types and `spec:` carry labels. A component asset placed on a named area has a plan footprint. |

## D. Balconies — an extension of the floor?

Represent a balcony as a space. A boundary to the outside with `type:open` or `air:1` makes it semi-outdoor. Its floor can come from the storey slab. A balcony marked `outside:1` follows the exterior floor rule above.

The boundary `spec:Railing air:1 h:1100` gives the railing height. For a section through a 1200 mm upstand with a handrail on its coping, a [wall connection](../reference/muro/detail.md#wall-connections) can supply local linework and material outlines. Koyu does not infer a continuous assembly from that detail.

## E. Attributes, classification, materials, quantities

| IFC | State | In koyu |
|---|---|---|
| `IfcPropertySet` / `IfcProperty` | ● | open `key:value` plus [the attribute ledger](../reference/muro/attributes.md). A key not in the ledger needs a namespace ([Extending attributes](open-vocabulary.md)) |
| `IfcTypeObject` / `IfcRelDefinesByType` | ◐ | [`asset`](../reference/muro/asset.md) holds opening and plan-component types. Wall types and other unmodelled types stay free words in `spec` |
| `IfcElementQuantity` | ◐ | `koyu stats` derives areas to wall centrelines. `koyu light` measures window and floor areas. A site can also supply a measured `area:` for comparison with the derived value. |
| `IfcClassification` | ◐ | Namespaced keys can carry external classifications such as bSDD, Uniclass or room-use codes. Koyu does not look up dictionary entries. |
| `IfcMaterial` / `IfcMaterialLayerSet` | ◐ | `spec:` is a label. Parts in a detail name materials for drawing. Koyu does not derive material layers across the building. |
| `IfcGrid` | ● | [`grid`](../reference/muro/grid.md) (grid lines plus offsets) |
| `IfcOwnerHistory` | — | Use external version control such as Git for change history. |

## F. Beyond the site, and the city

| IFC | State | In koyu |
|---|---|---|
| `IfcGeographicElement` (landscape) | ◐ | Exterior spaces and local surfaces can record approaches, parking and paving. A planting label has no built-in geometry. |
| `IfcMapConversion` / `IfcProjectedCRS` | ◐ | [`origin`](../reference/muro/origin.md) records projected coordinates and EPSG codes. [`azimuth`](../reference/muro/origin.md#azimuth) gives the bearing of +Y from true north. Koyu does not project coordinates. |
| IFC4x3 infrastructure (roads, rail, bridges, tunnels) | — | A road width supports frontage measurement. Transport and bridge models are outside the building scope. |

## G. Deliberately out of scope

| IFC area | Reason |
|---|---|
| Arbitrary shape representations | Muro accepts specific [written geometry](../reference/scope.md#limits) and derives solids. It has no generic mesh import. |
| Structural analysis (`IfcStructural*`) | Loads, reactions and member sizing belong to a structural analysis model. |
| Building services | Spaces can describe shafts, lifts and plant rooms. Koyu does not calculate service networks. |
| Process and cost (`IfcTask`, `IfcCostItem`) | Koyu does not schedule work or calculate costs. |
| Asset management and sensors (`IfcAsset`, `IfcSensor`) | Use a path or [`uid:`](../reference/identity.md) to join a space to an external record or live stream. |
| IFC style and presentation (`IfcStyledItem`) | Koyu has separate [drawing declarations](../reference/drawing.md). |

## The idea behind the mapping

A single concept can combine interpreted attributes, carried labels and derived geometry. For example, `air:1` affects classification and `h:1100` sets height. The label `spec:Railing` remains available to other programs. See [attribute tiers](open-vocabulary.md) and [level of detail](resolution.md#detail).

**Related** · [Comparison with IFC and USD](vs-ifc.md)
