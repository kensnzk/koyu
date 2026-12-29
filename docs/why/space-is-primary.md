---
title: The space-centred model
mode: explanation
---

# The space-centred model

A room can have a name, area and neighbours before its walls have
construction details. muro keeps these relationships in the building source.

<a id="for-thirty-years-nobody-digitised-the-reading"></a>
<a id="the-abstraction-level-is-not-new"></a>

## Spaces and boundaries {#what-happens-when-you-reverse-it}

A [space](../reference/muro/space.md) defines a region. A
[boundary](boundary-is-a-relation.md) ties two regions together.
An opening belongs to that boundary. The [first two plans](../index.md)
show how adding a room changes the shared wall.

## Adjacency and routes {#the-data-is-a-graph-already}

In the [two-room example](../examples/two-rooms.md), room A touches the
outside but has no exterior door. The route to the outside passes through
room B. [`graph`](../reference/cli/graph.md) shows the neighbours and their
connections. [`doors`](../reference/cli/doors.md) finds a route through the
fewest doors. In [spatial mode](../reference/muro/mode.md), contacts may stay unresolved and route queries are unavailable.

## Other elements {#the-claim-is-not-that-space-alone-describes-everything}

A [zone](../reference/muro/zone.md) groups spaces under a shared [path](paths.md).
[Columns](../reference/muro/column.md) can use a grid array or an explicit
grid-relative centre. [Beams and foundations](../reference/muro/members.md)
have their own declarations.

<a id="next"></a>

**Related** · [Defaults](silence.md) · [Derived information](source-and-derived.md)
