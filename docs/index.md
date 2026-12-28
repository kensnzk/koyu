---
title: koyu — writing architecture as text
mode: explanation
---

# koyu — writing architecture as text

**muro is the notation** — the language a `.muro` file is written in. **koyu is the toolchain that reads it** — the CLI, the API, the MCP server, the drawings. **koyu is also the name of the undertaking**, this documentation included, which is why the two meet on this page.

The distinction is not housekeeping: the two carry [separate version lines](reference/stability.md), and a file declares which language it is written in, not which program will open it.

**muro is an open notation for architectural drawings and the design
information they share.** A project can carry local plans and sections
alongside the spaces and openings they describe. See [drawing definitions
and application state](why/source-and-derived.md#drawing-definitions-and-application-state)
for the information needed to reproduce a sheet outside an editor.

**Space is the primary element.** A wall is not a thing; it is the boundary relation between two spaces. An opening is a connection cut into that boundary. The source describes spaces, boundaries and the dimensions of building elements. Core uses these declarations to derive plans, areas and circulation.

Save this room and its exterior as `first.muro`.

```muro
muro 2.1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

```sh
koyu plan first.muro -o first.svg
```

![Plan of room a enclosed by four walls along X1, X2, Y1 and Y2](img/start-index-one-room.svg)

The room `/L1/a` and the exterior `/out` are two spaces. Their single
boundary follows all four sides of the room, so the plan shows four walls.

Extend the X grid to 5400 mm, add room `/L1/b` between X2 and X3,
and declare its boundary with `/out`. Save the result as `second.muro`.

```muro
muro 2.1.0
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```sh
koyu plan second.muro -o second.svg
```

![Plan of rooms a and b with a shared wall along X2](img/start-index-two-rooms.svg)

The two rooms share an edge along X2. In building mode, koyu derives a
[wall](reference/muro/defaults.md) along that edge when the rooms have
no declared boundary between them. In [spatial mode](reference/muro/mode.md)
the edge stays unresolved.

The resolution is schematic-design level. A [roof or canopy](reference/muro/roof.md) can start with an outline. [Columns](reference/muro/column.md), [beams and foundations](reference/muro/members.md) can be positioned from the grid and measured in the same model. A whole building fits in a few hundred lines of text, which puts architecture on the same ground as git and LLMs.

## Where to start

| If you are | Go to |
|---|---|
| **new to koyu** | [Your first .muro](start/index.md) — one room to a two-storey house, 30–45 minutes |
| **wanting to run it first** | [Installing koyu](start/install.md) — from npm, or from source |
| **asking why it has this shape** | [Explanations](why/index.md) — space as primary, walls as relations, what green does not mean |
| **already knowing what you want to do** | How-to — [Add a storey](howto/add-a-storey.md) · [Subdivide a unit](howto/subdivide-a-unit.md) · [Let an agent write it](howto/agent-loop.md) |
| **looking a word up** | [Every construct in .muro](reference/muro/index.md) · [The koyu command](reference/cli/index.md) · [The diagnostic code index](reference/diagnostics/index.md) |
| **driving it from a program or an agent** | [Reading a building from a program](start/first-program.md) · [TypeScript API](reference/api/index.md) · [koyu-mcp](reference/mcp/index.md) |

## Two different questions

`koyu check` tells you whether **what is written is consistent as data**. That is all it tells you. A two-storey house that declares no door at all passes green, sealed shut.

Architectural validity is what `koyu validate` says, separately; circulation is answered by `koyu doors` and daylight by `koyu light`. That line is drawn in [Scope — what a green check means](reference/scope.md). Never argue from green that a building works — [the tutorial](start/index.md) walks you into that trap on purpose at stage 5.

## The name

戸牖 (*koyu*) means doors and windows — openings. Laozi, chapter 11: cut doors and windows to make a room; it is the emptiness within, the space, that makes the room useful, not the walls. For a notation in which space is primary, walls are relations, and openings are connections cut into boundaries, this is the oldest source there is. The homophone 固有 (*koyu*, "proper, intrinsic") is intended too — every space is addressed by a human-readable proper name, its hierarchical path.

The file extension is `.muro` (室, *muro* — room). The unit a file holds is not a building component but a room.
