---
title: Writing — write_layer / new_uids
mode: reference
---

# Writing — write_layer / new_uids

`write_layer` is **the only tool in the server that touches the disk.** `new_uids` writes nothing, but you call it in order to write.

**Commit before you let an agent write.** `write_layer` replaces files wholesale and has no undo. The server keeps not one previous version.

Every piece of output on this page was obtained by actually running it. Absolute paths are shortened to `<abs>`.

---

## write_layer

Pass the building entry to check a building layer. Pass the
[drawing entry](../drawing.md) to preflight a frame, the set itself
or a building layer against every configured page.

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | Entry path |
| `layer` | yes | Target `.muro` file, absolute or relative to the entry directory |
| `content` | yes | Full replacement text, nonempty |
| `allowErrors` | no | Allow staged building consistency errors. Defaults to false for muro 2.0.0 and true through 1.9. |

### Composition and scope

The candidate replaces one file in memory. The entry must reach that
file through its imports or its own path. A drawing entry also reaches
its `source` building and the building layers. A complete adjacent drawing
entry can be submitted with its building as `file` if its `source`
resolves to that building. Use the set as `file` for imported frames.
Read [layers](tools-read.md#layers) to choose an existing target.

The check covers the selected entry. Other entries may share a frame.
When editing an imported drawing file, `write_layer` rejects an in-place
upgrade from `drawings 1` or `drawing 1.0.0` to `drawing 1.1.0`, even
with `allowErrors`. Keep the earlier header or import a separate copy.
An entry can upgrade its own header. If the existing header is malformed,
a replacement can repair it. The proposal must still pass the selected
entry's version and drawing checks. Check other sets separately after
changing shared frame content.

A `drawing 1.1.0` replacement for an existing imported frame requires
read access to that file, even if its current header might already be
`drawing 1.1.0`. If access is denied, the server cannot verify the
version and leaves the file untouched. Restore read access or supply
a complete compatible `drawing 1.0.0` frame from a trusted copy. The
earlier grammar requires no version check against the stored frame.

Keep building and drawing entries distinct. Submit a new building or
set as its own entry with an existing parent directory. A missing
import can be supplied if the entry already refers to it. The server
rejects a separate, unreferenced layer. For a multi-file addition
prepare the files together in a working copy.

### Result and replacement

- `written` contains the absolute target on success. On rejection it
  is `false` with `ok: false` and `target`. Read `parseError` for a
  composition or scope failure, or `errors` for a failed check.
- A composed building returns `errors`, `warnings` and, when saved,
  `spaces`. A staged write can return a path alongside `ok: false`.
  Check [diagnostic codes](tools-verify.md#check) after a staged edit.
- The drawing check includes `pages` and `checks` when composition
  succeeds. A failing page, frame, reference or building prevents the
  write even when `allowErrors` is true. A building entry on its own
  does not discover drawing sets that reference it.
- Every write is limited to a `.muro` file under the entry directory.
  The server checks the resolved target and parent paths and rechecks
  the parent after creating directories. Invalid paths are tool errors.
  It writes a unique temporary file beside the target, then renames
  it into place. Atomicity applies to one file. Keep a recoverable
  version and coordinate concurrent editors separately.

---

## new_uids

> Mints fresh identity tokens (uid) to write onto spaces or zones with write_layer. They collide with nothing already composed into this model, and 80 bits of randomness keeps them apart from layers that are not composed here. **Nothing assigns a uid on its own** — call this only when a space has to be pointed at across renames (sensors, registers, long-running operations), and run check afterwards, because UID03 is the only thing that proves uniqueness

### Arguments

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `count` | no | How many to mint. Default 1. **An integer between 1 and 1000** |

```json
{"name": "new_uids", "arguments": {"file": "<abs>/examples/two-rooms.muro", "count": 3}}
```

```text
{
 "uids": [
  "u-msnnsna335w4nr50",
  "u-qkp41hwk4x8f8xx8",
  "u-qyw2359xr1qk8wps"
 ],
 "note": "Write these as uid: on a space or zone. No other element accepts uid (the ledger rejects it). A uid is carried across renames by hand — that act is the record of the design decision that it is still the same space"
}
```

The spelling is `u-` followed by 16 characters drawn from the digits and the lowercase letters minus the easily-confused `i`, `l`, `o` and `u`. That is 80 bits of randomness.

Out of range, it writes nothing and says so.

```text
count is an integer between 1 and 1000
```

### This tool writes nothing

**All that comes back is strings.** Nothing happens to the model. To use them, write one as `uid:` on a space or zone line with [`write_layer`](#write_layer).

```muro-part
space /L1/a room X1..X2 Y1..Y2 name:居室A uid:u-msnnsna335w4nr50
```

**Only `space` and `zone` accept `uid`.** Not boundaries, not openings, not assets — the attribute ledger rejects it there.

### Call it only when identity is actually needed

**Nothing mints a uid on its own.** The path is already the identity; `uid` is a second identity laid on top of it. Call this only when something has to keep pointing at the same space across a rename — a sensor ledger, an external registry, a long-running operation.

Carrying a `uid` through a rename is a manual act. **That act is itself the record of the design decision that this is the same space.**

### Run check afterwards

What `new_uids` guarantees is only that the tokens **do not collide with the uids already composed into this model.** Non-collision with uids in layers that are not composed here is merely probabilistic, resting on 80 bits of randomness.

**The only thing that actually proves uniqueness is `UID03`.** After writing, call [`check`](tools-verify.md#check).

## See also

- [Reading — model_summary / layers / spaces / canonical_json](tools-read.md) — read the original before writing
- [Verifying — check / validate](tools-verify.md) — the gatekeeper after a write, and the judgement beyond it
- [The protocol](protocol.md) — failures that come back as `isError` versus failures inside a `result`
- [import](../muro/import.md) — putting a new layer into the composition
- [over / drop](../muro/over-drop.md) — overriding or removing an existing declaration from another layer
- [Diagnostic codes](../diagnostics/index.md) — how to read what `check` returns
