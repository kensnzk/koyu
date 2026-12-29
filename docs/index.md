---
title: koyu — writing architecture as text
mode: explanation
---

# koyu — writing architecture as text

**muro** is an open notation for describing buildings and drawings in
`.muro` files. **koyu** reads these files, calculates areas and routes,
and draws plans and sections. The [notation and processor have separate
versions](reference/stability.md).

A space defines a region. A boundary relates two spaces, and an opening
belongs to a boundary. [Drawing definitions](why/source-and-derived.md#drawing-definitions-and-application-state)
specify how to present the same building on sheets.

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

The same file can specify [roofs](reference/muro/roof.md),
[columns](reference/muro/column.md), [beams and foundations](reference/muro/members.md).

## Where to start

| Task | Pages |
|---|---|
| Learn by doing | [Install koyu](start/install.md) · [First building](start/index.md) · [Building and sheets](examples/joined-library.md) |
| Complete a task | [How-to guides](howto/index.md) · [Examples by pattern](examples/by-pattern.md) · [Troubleshooting](howto/by-symptom.md) |
| Look up a rule | [Notation](reference/muro/index.md) · [Commands](reference/cli/index.md) · [Diagnostics](reference/diagnostics/index.md) |
| Use a program or agent | [First program](start/first-program.md) · [TypeScript API](reference/api/index.md) · [MCP server](reference/mcp/index.md) |
| Understand the model | [Design choices](why/index.md) · [Scope](reference/scope.md) |

<a id="two-different-questions"></a>

[`check` and `validate`](why/green-is-not-a-building.md) answer different
questions. A building can be consistent and still have no exit.

<a id="the-name"></a>

The names refer to openings (戸牖, koyu) and rooms (室, muro).
