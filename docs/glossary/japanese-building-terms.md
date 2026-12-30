---
title: Japanese building and regulatory terms
mode: reference
---

# Japanese building and regulatory terms

These terms occur in Japanese project labels and examples. The
[glossary](../glossary.md) defines the model quantities and notation.
[Documentation search](../reference/mcp/tools-documentation.md#search_documentation)
accepts the names on both pages.

In this context 建築 refers to architecture and 建築物 to a building as
a legal object. A model describes spaces and their relationships.
Its measurements do not establish compliance with local regulations.

## Area and ratios

See [areas and ratios](../glossary.md#areas-and-ratios) for the model quantities.
The `site` report does not apply Japanese road-width restrictions or
floor-area exemptions for parking and common corridors.

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| exclusive floor area | 専有面積 | The part a unit owner uses alone | The `exclusive` figure on the `By lease.category:` line of `stats --by lease.category`. The key is the author's own — koyu carries it and reads nothing into it. Write it on a zone and a dwelling divided into rooms counts as one dwelling alongside one that is not |
| common area | 共用部, 共用部分 | Corridors, stairs, lift lobbies — what everyone uses | The `common` figure on the same line |
| rentable ratio | レンタブル比 | Lettable area as a share of gross floor area | The percentage beside the `rentable` figure, taken against `Total` |

## Site and landscape

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| site | 敷地 | The site selected for measurement | [Site quantities](../reference/cli/site.md) |
| road | 道路 | An exterior space with a road width | [Site measurements](../reference/cli/site.md) |
| front road | 前面道路 | The road the site adjoins | `space /road-s road:22000 outside:1`. The width is written in millimetres. |
| neighbouring boundary, neighboring boundary | 隣地境界 | The line between this site and the next | An edge of the `polygon`, or a boundary between a space within the site and an exterior such as `/out/n` |
| corner cut | 隅切り | Cutting the corner off a site at an intersection | Write a `line` indented under the boundary |
| pedestrian setback | 歩道状空地 | Part of the site used as though it were a pavement | A space with a region on L1 and `outside:1`. |
| fence | 塀, フェンス | A structure enclosing the site | Use `spec:` to describe the boundary. Add `air:1` when it admits outside air. |

## Rooms and use

| Term | Other names | Definition | How koyu treats it |
|---|---|---|---|
| habitable room | 居室 | A room used continuously for living, working or leisure. A term of Article 2(4) | **Never inferred from the type.** Whether it is in scope for daylight is written as `daylight:1` or `daylight:0`, because a change of use changes the judgement for a room of identical dimensions |
| party wall | 戸境壁 | The wall between two dwellings | Written with the boundary's `spec` and `sound:` (acoustic grade) |
| interior corridor | 内廊下 | A common corridor running inside the building | A `corridor`-typed space. It does not become semi-outdoor unless it faces the outside |
| fire compartment | 防火区画 | A range subdivided to contain a fire | Carried by `fire:` (a fire rating) on the boundary and by the door assets (`fire:特定防火設備` and the like). Which compartment a room falls in is a key of the author's own, such as `fire.compartment:`. Whether a compartment is properly formed is not judged |
| back of house, backyard | バックヤード | The operational part the public does not see | A `backyard`-typed space. Whether a common corridor can reach vertical circulation without passing through one is what `validate` looks at |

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
