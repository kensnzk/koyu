---
title: "MCP tools for replacing layers and generating identifiers"
mode: reference
---

# MCP tools for replacing layers and generating identifiers

Keep the relative paths of [a complete entry](../../../examples/house/main.muro) when copying layers.

`write_layer` is the only tool that writes source files. `new_uids` returns identifiers without changing any file.

Commit first. `write_layer` replaces the entire file and has no undo.

## write_layer

Pass the building entry to check a building layer. Pass the
[drawing entry](../drawing.md) to preflight a frame, the set itself
or a building layer against every configured page.

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | Entry path |
| `layer` | yes | Target `.muro` file, absolute or relative to the entry directory |
| `content` | yes | Full replacement text, nonempty |
| `allowErrors` | no | Set to `true` to save a replacement with structural errors in a building entry, or `false` to reject it. |

For the composed candidate, `allowErrors` defaults to `true` through
muro 1.9 and `false` from 2.0 onward.

For example, if the replacement parses but references an undefined space,
`ok` is false in **every** row. Read `written` to tell whether the
server saved the replacement. A saved result contains the absolute
target path. A rejected result contains `false` and preserves the
previous bytes.

| Composed building after replacement | Omit `allowErrors` | `true` | `false` |
|---|---|---|---|
| No version line (muro 1.1) | Saved | Saved | Rejected |
| Declared version through 1.9 | Saved | Saved | Rejected |
| 2.0 and later, including 2.0.0 | Rejected | Saved | Rejected |

The previous file's header does not choose the default. A syntax
error or a failed drawing preflight prevents saving in every column.

### Composition and scope {#composition-and-scope}

With the default in muro 2.0 and later, structural errors leave the
file unchanged. An explicit `true` allows a staged building edit even
with errors. A parse failure or a failed drawing check always prevents
the write. Inspect `written` to determine whether the file changed.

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

### Result and replacement {#result-and-replacement}

Read the JSON report in `content[0].text` even when the server rejects a candidate.

- A rejected candidate sets `result.isError` to `true`. The report includes
  `written: false`, `ok: false` and `target`. Read `parseError` for a
  composition or scope failure, or `errors` for a failed check.
- A successful write returns the absolute target path in `written` and
  omits `isError`, even when a staged building edit has `ok: false`.
- A composed building returns `errors`, `warnings` and, when saved,
  `spaces`.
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

## new_uids

Use a `uid` to keep a reference to a space or zone across renames.
Carry the same value to the renamed declaration. This call returns strings
and leaves the files unchanged.

### new_uids arguments {#arguments}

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

| Property | Behaviour |
|---|---|
| Format | `u-` and 16 lowercase letters or digits, excluding `i`, `l`, `o` and `u` (80 random bits) |
| Scope | Generated IDs exclude those in the composed model. Unloaded layers may contain duplicates. |
| Assignment | Set `uid:` on a `space` or `zone` using [`write_layer`](#write_layer). |
| Verification | Run [`check`](tools-verify.md#check) after composition to detect duplicates (`UID03`). |

```muro-part
space /L1/a room X1..X2 Y1..Y2 name:居室A uid:u-msnnsna335w4nr50
```

An out-of-range count returns this error.

```text
count is an integer between 1 and 1000
```

**Related** · [Reading tools](tools-read.md) · [Verification tools](tools-verify.md) · [The protocol](protocol.md) · [import](../muro/import.md) · [over / drop](../muro/over-drop.md) · [Diagnostic codes](../diagnostics/index.md)
