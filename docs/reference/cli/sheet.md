---
title: Print a drawing set
mode: reference
---

# Print a drawing set

Use `koyu sheet` to check a drawing set or print its pages.
The npm package includes the Riverside Archive building, its drawings,
opening types, and DXF and PDF frame resources. From a project with a
local npm installation, run

```sh
archive=node_modules/@kensnzk/koyu/test/fixtures/riverside-archive
node_modules/.bin/koyu sheet "$archive/drawings.muro" -o out
node_modules/.bin/koyu sheet "$archive/ja.muro" -o out/ja
```

The Japanese example uses the same building, with translated frame
labels, a plan reference to the E3 detail, a schedule and the detail.
Keep the package's directory layout when copying the example. Its
building imports the component library from `../../../assets/plan`.

From a repository checkout with the CLI on PATH, run

```sh
koyu sheet test/fixtures/riverside-archive/drawings.muro -o out
koyu sheet test/fixtures/riverside-archive/drawings.muro --id A-501 -o out
```

## SVG output and drawing selection

The entry is a drawing file. It references the building that supplies
the geometry, project name and opening placements. Each result is a
self-contained SVG with physical paper dimensions by default. Print at 100%.
`-o` or `--out` names a directory, default `out`. The command prints the
paths it writes. `--id` selects a drawing number including all its pages.

See the [drawing notation](../drawing.md) for imports, options, reusable
frames, schedules and annotations.

## Inspect without writing

```sh
koyu sheet set.muro --list --json
koyu sheet set.muro --check --json
koyu sheet set.muro --diff revised.muro --json
```

These three modes are mutually exclusive. Each accepts an optional
`--json` at the end. Listing composes the entry and its building.
Checking renders the entire set in memory. It reports `ok`, `errors`,
`warnings`, output `pages` and `checks` by category. See the
[limits of the checks](../drawing.md#drawing-checks).
When a selected section detail cannot replace a full opening cut,
the command also reports the warning on standard error while writing
SVG or PDF. The output keeps the ordinary opening.

### Comparing two drawing sets

A comparison reports changes to the building, source path, settings,
and output pages. See [result fields](../api/index.md#drawing-sets).

## Checking a drawing set in memory

From the repository root, check the [joined library](../../examples/joined-library.md)
with its referenced building. Exit 0 indicates that no error prevented
the drawings from passing the checks. A warning alone permits exit 0.
This command does not save an SVG or a PDF.

```sh
koyu sheet examples/joined-library/drawings.muro --check
```

```text
23 pages, 0 errors, 0 warnings
```

## Print PDF

```sh
koyu sheet test/fixtures/riverside-archive/sections.muro --pdf out/section.pdf
koyu sheet test/fixtures/riverside-archive/drawings.muro -o out --pdf out/drawings.pdf
```

`--pdf` writes the selected sheets to one PDF in declaration order.
Give `-o` as well to keep the SVG files. The printer uses a temporary
browser profile and a separate page size for each sheet. It checks the
page count, removes the print margin and maps each page back to the
declared millimetres. Print at actual size.

When a font maps a Japanese character to its radical for text extraction,
the printer checks single-character PDF mappings against the written SVG
text. It restores a matching kanji only if the match is unique across
the set. It also corrects a space mapped to U+0001 and an em dash mapped
to U+0336 or U+2015 when the SVG text supports the correction. If the
set contains a written horizontal bar (U+2015), the printer preserves
that mapping. Ambiguous mappings remain as printed. An outlined PDF frame
has no searchable text. Use the SVG for the written labels.

Both PDF operations use local Python 3 with PyMuPDF. Set `KOYU_PYTHON`
to that Python executable if it is not `python3` on PATH. Printing also
needs headless Chrome or Chromium. Set `KOYU_CHROME` to the executable
if it is outside the usual macOS or Linux install paths. The browser
has 90 seconds to print. Neither tool is needed for SVG with native or
DXF borders.

## Errors and exit status

The command checks the building, resolves the selected views and checks
their bounds before writing. An oversized view or schedule cell fails
at the requested scale. Change the scale, viewport or grid explicitly.
Exit 0 means the requested operation succeeded, 1 indicates a source, drawing or
file error, and 2 indicates command usage.
