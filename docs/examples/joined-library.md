---
title: Joined library, from a building to a revised drawing set
mode: tutorial
---

# Joined library, from a building to a revised drawing set

The excerpts omit the frames and detail definitions used by the building. Use the [complete building entry](../../examples/joined-library/main.muro) to reproduce the example.

From a checkout, run `npm ci` and `npm run build` with Node.js 22 or later.
Keep the example intact and work in a new directory.

```sh
mkdir -p out/library
cp examples/joined-library/main.muro examples/joined-library/drawings.muro out/library/
node dist/cli.js check out/library/main.muro
node dist/cli.js plan out/library/main.muro -l L2 -o out/library/plan.svg
node dist/cli.js section out/library/main.muro --at B1+3000 -o out/library/cut.svg
```

## Building and cut

Open `main.muro`. Levels L1 to L3 share a stair. `frame AB` turns
the east wing through 24 degrees. The four corners in the link below
connect the main grid and AB on every occupied level.

```muro-part
space /L1..L3/link gallery cell:X4,Y2;A1,B1;A1,B2;X4,Y3
```

Follow the L2 link to the reading room. Its `platform` area follows
a path and rises 350 mm. The adjoining void uses `/rim` on the shared
edge, with its wall top 1100 mm above L2. The section passes through
that void and shows the forum below. The west hall has a circular
front and a ceiling profile on parallel axes. The west, link and
east roofs have separate definitions.

## Connection, register and print

Find `detail Joint joint`. It checks the wall thickness and locates
the parts from both faces. The boundary to the exterior uses

```muro-part
boundary /L1..L3/office /out spec:RC
  attach base Joint at:0.5 span:900 edge:N
```

The section at X1+2000 cuts through the attachment. Open A-201 and
follow its reference to A-401. Check the plan on A-402 and the cropped
section on A-403. The building still supplies the wall outside the
replacement. See [connections](../reference/muro/detail.md#wall-connections).

```sh
node dist/cli.js sheet out/library/drawings.muro --list --json
node dist/cli.js sheet out/library/drawings.muro --check --json
node dist/cli.js sheet out/library/drawings.muro -o out/library/pages
node dist/cli.js sheet out/library/drawings.muro --pdf out/library/library.pdf
```

The last command needs the [printing tools](../reference/cli/sheet.md).
A-501 has several pages. Locate the door type D. Its width and height
come from `Leaf`. The path in its elevation draws the opening symbol.

## Revise one shared point

Copy `out/library/main.muro` to `out/library/wide.muro`. In `Leaf`
change `elevation point H 1000,2200` to `elevation point H 1100,2200`.
Copy `drawings.muro` to `wide-set.muro` in the same directory and
change only its `source` to `./wide.muro`.

```sh
node dist/cli.js check out/library/wide.muro
node dist/cli.js diff out/library/main.muro out/library/wide.muro --json
node dist/cli.js sheet out/library/drawings.muro --diff out/library/wide-set.muro --json
node dist/cli.js sheet out/library/wide-set.muro --check --json
```

A model difference gives `diff` exit status 1. The changed SVG pages
are A-101, A-102, A-103, A-202, A-310, A-311, A-402 and A-501-1.
Compare the opening widths in the plan and register. A-401 stays
unchanged because the joint reads the wall faces. Changing the
revision in the title block would also change other sheets.
