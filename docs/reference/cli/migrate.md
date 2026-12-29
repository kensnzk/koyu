---
title: migrate
mode: reference
---

# koyu migrate {#migrate}

Compare muro 1.9 entries with their 2.0.0 readings in memory. The target is fixed at 2.0.0. For 2.1.0, follow the [separate migration steps](../muro/version.md#migrating-a-building-from-200-to-210).

```text
koyu migrate <entry> [more entries] [--drawings <set>] [--keep-positions] [--json | --patch]
```

## Candidate report and exit codes

The default changes the entry header in memory. Each report gives the winning
door and window types, placement counts, changed widths, positions,
level-relative bottoms and heads, and candidate diagnostics. With
`--json` the array also includes unchanged placements, type attributes
and the paths of the files that would change. A broken entry has an
`error` and does not stop the batch. Exit status is 0 when every
candidate passes, 1 on a failure and 2 for incorrect usage. A movement
alone can pass in the default mode.

## Comparing affected sheets

For one building, `--drawings` takes a drawing entry for that same file.
The comparison includes the changed page numbers and pages added or
removed by pagination. It compares rendered SVG bytes. A rejected
candidate's preview is provisional. Check the final set separately
with [sheet](sheet.md).

## Comparing placements in a muro 1.9 entry

Copy the [sealed building](ci.md#a-check-only-ci-quietly-stops-looking-at-the-judgement) to `old.muro` and change the first line to `muro 1.9`.
This entry declares no openings. The comparison exits 0.

```sh
koyu migrate old.muro
```

```text
old.muro adopt 0 of 0 placements changed, 0 errors
```

A second run on a file already converted to 2.0.0 exits 1. The
command accepts only 1.9 entries. Review an older copy to compare
placements again.

## Retaining positions

`--keep-positions` moves opening and opening asset `sill` values to
the carried key `legacy.sill`, including patches in imported layers.
This keeps the numbers and restores the earlier head or door baseline.
It also prevents these values taking effect on future uses of the same
types. An existing `legacy.sill` on a relevant line is an error.
If the winning asset changes a dimension or station, the report fails.
Write the old value explicitly on that placement and repeat the check.
Inspect styles, namespaced schedule fields and every user of a shared
layer before adopting the changes.

## Reviewing a patch

`--patch` emits a unified patch for one passing candidate. Work from
a common project root with ordinary relative file names. The command
never edits the source. Keep the patch outside the input tree, review
it and test it with `git apply --check` before applying to a copy.
On rejection, the command exits 1 and writes the reason to standard
error without emitting a patch. A report with `changed: 0` counts
placements only. The proposed patch can still change the header and
imported layers. In both cases all source bytes remain intact.
Compare [changes](diff.md) and review [the migration conditions](../muro/version.md#migrating-a-building-from-19-to-200).

The preview pairs boundaries in source order, including those with no
openings. A change to the boundary count, host file, endpoint pair or
opening count aborts comparison. The kind, type reference and source line
must also identify the same opening in both readings.
