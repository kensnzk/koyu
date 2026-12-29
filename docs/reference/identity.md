---
title: "Identity by uid, path or local name"
mode: reference
---

# Identity by uid, path or local name

A `uid` is optional. Use one to keep an external reference, such as a sensor binding, valid across a [rename](../howto/survive-a-rename.md). See [a complete example](../../examples/spatial/main.muro).

```muro-part
space /L5/A/ldk ldk X1..X2 Y1..Y2 name:LDK uid:u-7f3k9m2qx4b8dhtv
```

## What carries identity

| Subject | Where identity comes from |
|---|---|
| **A space or zone with a uid** | **the uid is authoritative.** Rename the path and it is still the same thing |
| **A space or zone without one** | matched by path. Rename it and the correspondence is cut |
| **A relation (boundary)** | The endpoint pair and `edge` restriction identify a boundary. For [duplicate checks](diagnostics/bnd.md#bnd02), a written `line` also distinguishes boundaries. A boundary cannot carry a `uid`. |
| **Openings, `seg`s, `area`s, columns** | For set edits, use a name unique within the same group in its container ([UID04](diagnostics/uid.md#uid04) rejects duplicates). The container is the boundary for openings and `seg`s, the space for `area`s, and the whole model for columns |

Only `space` and `zone` accept `uid`. Other attribute bags reject it with [ATT03](diagnostics/att.md#att03). On `level` it is a syntax error. A namespaced key such as `acme.uid:` is [carried data](scope.md) and has no effect on matching.

## Spelling

A user-supplied token must be nonempty and contain no whitespace ([UID02](diagnostics/uid.md#uid02)). Values parsed as numbers are rejected ([UID01](diagnostics/uid.md#uid01)). Prefix a sequence of digits to preserve leading zeros.

```text
u-7f3k9m2qx4b8dhtv
```

Generated tokens have 18 characters. The prefix `u-` prevents numeric conversion. The remaining 16 lowercase Crockford base32 characters exclude `i`, `l`, `o` and `u` and encode 80 random bits. Neither kind, path nor content is encoded.

## Generation and uniqueness {#generation}

[`newUids`](api/functions.md#model) and the MCP tool [`new_uids`](mcp/tools-write.md#new_uids) return fresh tokens. Assignment is explicit, including in `write_layer`.

```ts
import { newUids } from "@kensnzk/koyu/model";
const [a, b] = newUids(model, 2);
```

The generator avoids collisions within the composed model. Across repositories or uncomposed layers, a million independent tokens have a collision probability below 10⁻¹². Run `check` after composition to detect duplicates across all spaces and zones ([UID03](diagnostics/uid.md#uid03)).

## A name must point at one thing

Replacing or removing a member in a [set edit](muro/over-drop.md) requires one instance with the given name. Duplicate names within a container give [UID04](diagnostics/uid.md#uid04). Composition also rejects an ambiguous target in `= window W1`, `- column C1` or `drop`.

An asset name identifies a type. Two instances of the same asset may share a wall. Give each opening a distinct `name:` to identify it. A name equal to the asset’s `name:` counts as inherited, even when repeated on the opening.

```muro-part
asset W1 window w:2600 h:2200 sill:0 name:掃き出し窓
```
