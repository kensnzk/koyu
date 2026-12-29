---
title: "Preserve identity across renames"
mode: howto
---

# Preserve identity across renames

Start with a file that passes [`check`](../reference/cli/check.md). Add a `uid` when a sensor, building management system or register must follow a space or zone across path changes. Otherwise `diff` matches by path. See [a complete example](../../examples/spatial/main.muro).

## 1. Select a space or zone {#select}

Only `space` and `zone` accept `uid:`.

```muro
muro 1.9
name Office
unit mm

grid X 0 6400 12800
grid Y 0 8400
level L1 0 h:2800 slab:400
level R 3200 slab:400

space /L1/office room X1..X2 Y1..Y2 name:Office uid:u-7f3k9m2qx4b8dhtv
space /L1/meeting room X2..X3 Y1..Y2 name:Meeting-room
space /out name:Outside outside:1

boundary /L1/office /L1/meeting t:120 spec:LGS
  door w:900 h:2000 name:D1
boundary /L1/office /out edge:W t:200 spec:RC
  window w:2400 h:1800 name:W1
boundary /L1/meeting /out edge:E t:200 spec:RC
  door w:1800 h:2100 name:Front-entrance
boundary /L1/office /out edge:S
boundary /L1/office /out edge:N
boundary /L1/meeting /out edge:S
boundary /L1/meeting /out edge:N
```

Other declarations, including boundaries, openings, segments, areas, columns and assets, reject it.

```text
✖ bad-uid.muro:line 14: boundary /L1/office | /L1/meeting carries uid:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.uid:bd-1)
```

A boundary takes its identity from its endpoints. For openings and columns, use [local names](#5-point-at-openings-and-columns-with-name).

## 2. Choose or generate a uid {#generate}

Use a nonempty token such as `sp-ldk-north`. Whitespace and all-digit tokens fail.

```text
✖ numeric.muro:line 10: A uid cannot be a token of digits alone: uid:123 (write something like sp-123)
```

Pass these `tools/call` parameters to a [connected client](install-mcp.md)
to request tokens through [`new_uids`](../reference/mcp/tools-write.md#new_uids).

```json
{"name":"new_uids","arguments":{"file":"main.muro","count":2}}
```

```json
{
 "uids": [
  "u-92r9rzs4r9sqgv42",
  "u-j2dnk4pmg2z6f8dq"
 ],
 "note": "Write these as uid: on a space or zone. No other element accepts uid (the ledger rejects it). A uid is carried across renames by hand — that act is the record of the design decision that it is still the same space"
}
```

Or call [`newUids`](../reference/api/index.md) in TypeScript.

```ts
import { newUids } from "@kensnzk/koyu/model";
import { parseFile } from "@kensnzk/koyu/node";

const model = parseFile("main.muro");
const [uid] = newUids(model);
```

Assign each token explicitly. Even `write_layer` leaves assignment to you. The generator avoids duplicates in the composed model. Run `check` after importing other layers to detect [collisions](../reference/identity.md).

```text
✖ Duplicate uid: u-7f3k9m2qx4b8dhtv (space /L1/office — dup.muro:line 10, space /L1/meeting — dup.muro:line 11)
```

## 3. Compare the two paths {#compare}

Rename `/L1/office` to `/L1/studio`, change its display name and run [`diff`](../reference/cli/diff.md). Keeping the `uid` gives one rename.

```text
$ npx tsx src/cli.ts diff a.muro b.muro
renamed /L1/office → /L1/studio (uid:u-7f3k9m2qx4b8dhtv)
± /L1/studio: name Office → Studio
```

Without it, the space and its boundaries appear as removals and additions. The old external path no longer resolves.

```text
+ space /L1/studio (room 53.76 m2)
− space /L1/office (room 53.76 m2)
+ boundary /L1/meeting | /L1/studio (wall t:120)
+ boundary /L1/studio | /out edge:N (wall)
+ boundary /L1/studio | /out edge:S (wall)
+ boundary /L1/studio | /out edge:W (wall t:200)
− boundary /L1/meeting | /L1/office
− boundary /L1/office | /out edge:N
− boundary /L1/office | /out edge:S
− boundary /L1/office | /out edge:W
```

## 4. Split or merge spaces {#split-merge}

Keep the token when the space retains its identity. For a split, keep it on the main part and issue a fresh token for the other part. For a merge, keep the surviving space’s token.

## 5. Point at openings and columns with `name:`

Name openings, `seg`, `area` and columns within their [containers](../reference/identity.md). An asset name such as `asset W1 window … name:Sliding-window` identifies a type, so two instances in one wall can share it.

```muro-part
boundary /L1/office /L1/meeting t:120 spec:LGS
  door w:900 h:2000 name:D1
```

Use the instance name in a set edit.

```muro-part
over /L1/office /L1/meeting
  = door D1 w:1000
```

A duplicate instance name makes the target ambiguous.

```text
✖ twoname.muro:line 18: Duplicate opening name within boundary /L1/office | /out: W1 (twoname.muro:line 17, twoname.muro:line 18) — the name is what identifies it inside its container
```

## 6. Move a named opening {#move}

Move `door D1` to `from-start:750` and run `diff`. An unnamed door would appear as a deletion and insertion.

```text
± boundary /L1/meeting | /L1/office: door D1 at 0.5 → from-start:750
```

## Where it goes wrong

| Symptom | Cause |
|---|---|
| `uid:0123` errors | an attribute value shaped like a number becomes a number and loses the token's distinctness; write `uid:sp-0123` |
| `uid:` errors even though it looks right | only `space` and `zone` accept it; on a `level` it stops at read time |
| `acme.uid:` passes but `diff` sees no rename | a namespaced key is only carried; `diff` does not read it as identity |
| `= window W1` fails as "not unique" | two openings share a name on one boundary; `check`'s UID04 says the same |
| uids collide with another layer at `import` | choose a prefix per layer, or let `new_uids` mint them |

A [namespaced attribute](../reference/muro/attributes.md) carries data without establishing identity.

```text
$ npx tsx src/cli.ts check ns.muro
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately

$ npx tsx src/cli.ts diff ns.muro ns2.muro
+ space /L1/studio (room 53.76 m2)
− space /L1/office (room 53.76 m2)
```
