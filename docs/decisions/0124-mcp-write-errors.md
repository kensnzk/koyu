# Report rejected replacements as MCP tool errors

When a client treats a rejected replacement as a successful write, it
can run `check` on the previous file and mistake a passing result for
confirmation of the edit.

Set `isError` on the MCP result when `write_layer` returns `written: false`.
Keep the JSON report in the text content so the caller can correct the
candidate. A staged write can succeed with `ok: false`, so that field
cannot determine whether the server saved the file.
