---
title: "Line syntax, building name and units"
mode: reference
---

# Line syntax, building name and units

Each line is one statement. See [a complete example](../../../conformance/cases/syntax-lines-example/main.muro), [declarations](index.md) and [positions](positions.md).

```text
keyword positional… key:value…
```

```muro
muro 2.1.0
name   Corner   Office
unit mm

grid X 0 6400 12800
grid Y 0 5600

level L1 0 h:2700 slab:200

space /L1/ldk  ldk  X1..X2 Y1..Y2 name:"Living and dining" acme.note:"#3 and #4"
space /L1/hall hall X2..X3 Y1..Y2 name:Hall           # a trailing comment
space /out     name:Outside outside:1

boundary /L1/hall /out t:150 spec:EW1
  door w:900 h:2100 edge:S name:Entry-door
boundary /L1/ldk /out
```

## Tokens

Whitespace, including tabs, separates tokens outside quotes. Blank lines are ignored. Lines have no terminator or continuation, including trailing `\`. Use `import` to split a project across files.

Positional order depends on the keyword. In `space /L1/ldk ldk …` the path precedes the type.

## Comments and quotes {#comments-quotes}

An unquoted `#` starts a comment through the end of the line.

```muro-part
# this whole line is a comment
space /L1/hall hall X2..X3 Y1..Y2 name:Hall   # and everything from here
```

A double quote can occur anywhere in a token. Inside a pair, spaces and `#` are literal. The quotes themselves disappear. An unmatched quote gives `Unclosed quote`.

| Written | Value |
|---|---|
| `name:"Living and dining"` | `Living and dining` |
| `name:South"ern"Room` | `SouthernRoom` |
| `acme.note:"#3 and #4"` | `#3 and #4` |
| `h:"2400"` | the number `2400` — quoting does not stop numeric reading |

## Indentation

Leading whitespace attaches a line to the preceding top-level declaration. One space suffices. Extra depth creates no further nesting. The [indented-line table](index.md#indented-lines) lists every allowed parent. An unexpected child is an error. For example, `over` accepts `+`, `-` and `=`, not a bare `door`.

An indented line applies to every expanded parent. A `door` under `boundary /L3..L10/a /L3..L10/b` repeats on eight storeys. On a vertical `stack` an opening or `seg` also repeats, but is ignored with a warning. A drawn `line` there gives LIN02.

## key:value {#key}

Split at the first `:`. An empty key (`:x`), empty value (`name:`) or repeated key on a line is an error. Values matching `-?\d+(\.\d+)?` become numbers, even when quoted. Other values remain strings.

```text
h:2400        → the number 2400
h:2400.5      → the number 2400.5
h:24OO        → the string "24OO"  (those are letter O's)
name:0123     → the number 123     (the leading zero is gone)
uid:0123      → an error — a uid may not be a token of digits alone
```

An invalid numeric field produces an input error such as `The attribute h is written as a number: 24OO` or ATT01. Keys absent from the [attribute list](attributes.md) require a namespace such as `acme.note` or trigger ATT03.

## Telling positionals from attributes

The parser uses `..`, an initial `/` and `:` to distinguish token roles. For example, `space /L1/a room name:Room X1..X2 Y1..Y2` also accepts the region before the attribute.

```muro-part
asset SD1 door w:800 h:2000 style:sliding name:Sliding-door

boundary /L1/a /L1/b
  door SD1 at:0.3        # refers to the asset SD1
  door w:900 name:D2     # a name goes in name:
```

On an opening, the first non-attribute token references an asset. `door D2 w:900` fails if D2 is undefined. Use `name:` for the opening name.

## Normalisation and provenance

Input uses NFC so precomposed and combining forms identify the same path. Compatibility characters such as `㎡` and `①` retain their spelling. A positioned diagnostic prints `<file>:line <N>: <message>` with the declaring file even after composition.

## Building declarations {#building}

Both declarations are optional and unindented. See [a complete example](../../../conformance/cases/syntax-name-name/main.muro).

### name — the building name

```muro-part
name Corner Office
```

`name` consumes the rest of the line. For example, `h:2600` in `name Floor 3 remodel h:2600` is part of the name. Tokenisation still removes comments and quotes and collapses separating whitespace.

```muro
name  Corner  Office # provisional
unit mm
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

The building's name here is `Corner Office`.

```text
$ npx tsx src/cli.ts json nm.muro
{
  "format": "koyu-canonical/2.1",
  "name": "Corner Office",
  "unit": "mm",
```

An empty name fails.

```text
✖ nm.muro:line 1: name takes a value
```

koyu accepts identical names. A different name fails at the later declaration.

```muro-bad
name A
name B
grid X 0 3600
grid Y 0 4000
```

```text
✖ n2.muro:line 2: name is declared once (already "A" — in the base layer when composing)
```

An imported layer can supply the name. See [declaration locations](import.md#what-is-declared-exactly-once).

`name:` labels an individual space, zone, subdivision or opening.

```muro-part
name Corner Office                      # the building's name — the whole rest of the line
space /L1/hall hall X1..X2 Y1..Y2 name:Lobby   # a space's display name — an attribute
```

Canonical JSON stores the building's `name` at the top level and each element's `attrs.name` on the element. An unwritten name is omitted.

### unit — the unit

```muro-part
unit mm
```

Only `unit mm` is accepted. It can repeat in any layer. Canonical JSON always emits `"unit": "mm"`, even if omitted.

```text
✖ n3.muro:line 1: The only unit in v0 is mm: m
```

| Quantity | Unit |
|---|---|
| Length (coordinates, dimensions, wall thickness, ceiling height, opening width) | mm |
| A position along a segment | A centre ratio in 0..1 or a gap from one end in mm. See [opening positions](door.md#at--where-along-the-segment). |
| Reported area | m² (to the wall centerline) |
| Angle | Degrees. The `angle` option on [grid frames](grid.md), [part placements](detail.md#standalone-parts) and [attachments](detail.md#host-coordinates) turns counterclockwise from the applicable reference axis. |

A decimal such as `0.1` may appear in a length, but the offset in a [grid reference](positions.md) is an integer only (`X2+600.5` is rejected as an undefined grid line name).

`name` and `unit` may appear among other declarations. Put grids and levels before use. For the entry header see [version](version.md).

```muro-part
muro 2.1.0
name Corner Office
unit mm
grid X 0 6400 12800
grid Y 0 5600
level L1 0 h:3600 slab:600
```
