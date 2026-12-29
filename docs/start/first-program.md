---
title: Reading a building from a program
mode: tutorial
---

# Reading a building from a program

With Node.js 22 or later, read the [tutorial house](index.md), print areas and diagnostics, then inspect a space in canonical JSON.

## Setting up

Make a working directory and install koyu plus `tsx`.

```sh
mkdir koyu-first && cd koyu-first
npm init -y
npm install @kensnzk/koyu
npm install --save-dev tsx
```

Put `"type": "module"` in `package.json`. For the building to read, drop in `house.muro` — copy the [complete final stage](../../examples/steps/06-finished.muro) from [the tutorial](index.md). The excerpt omits the boundaries and upper rooms.

```muro-part
muro 2.1.0
name 小さな家

grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
level L2 2800 h:2400 slab:400

space /L1/ldk ldk X1..X2 Y1..Y2 name:LDK floor:オーク daylight:1
...
```

## Reading the building {#twenty-lines}

Create `read.ts`.

```ts
import { parseFile } from "@kensnzk/koyu/node";
import { checkDiagnostics, toCanonical } from "@kensnzk/koyu";
import { areaM2, isOutside } from "@kensnzk/koyu/model";

const model = parseFile(process.argv[2] ?? "house.muro");

console.log(`${model.spaces.size} spaces / ${model.boundaries.length} boundaries`);

for (const space of model.spaces.values()) {
  const area = areaM2(space);
  if (isOutside(space) || area === undefined) continue;
  console.log(`  ${space.path}  ${space.type ?? "—"}  ${area.toFixed(2)} m2`);
}

const diagnostics = checkDiagnostics(model);
for (const d of diagnostics) {
  console.log(`  ${d.severity} ${d.code} line ${d.line} — ${d.message}`);
}
console.log(diagnostics.some((d) => d.severity === "error") ? "not consistent" : "consistent");

const canonical = JSON.parse(toCanonical(model));
console.log(canonical.spaces["/L1/ldk"]);
```

Run it.

```sh
npx tsx read.ts
```

```text
5 spaces / 7 boundaries
  /L1/ldk  ldk  14.40 m2
  /L1/hall  hall  7.20 m2
  /L2/bed  bedroom  14.40 m2
  /L2/hall  hall  7.20 m2
consistent
{
  type: 'ldk',
  at: [ 'X1', 'Y1', 'X2', 'Y2' ],
  attrs: { daylight: 1, floor: 'オーク', name: 'LDK' }
}
```

## Reading the output {#what-those-twenty-lines-do}

Find the room path in `model.spaces`. `parseFile` resolved its imports on disk. Boundaries are separate records in `model.boundaries`.

Compare the printed rows with the house. The loop skips missing regions and outside spaces. `areaM2` reports m² to wall centrelines. A dash indicates an omitted [space type](../reference/muro/space.md), allowed from 1.1.

In `checkDiagnostics`, each code has a fixed severity. Count errors by `severity` and use `message` and any `line` and `file` to locate the cause.

`JSON.parse` converts the string from `toCanonical` to an object. Look for the written boundaries. The derived walls are absent.

## Feeding it a broken file

Remove `edge:S` from the bedroom window in `house.muro`, save the result as `broken.muro`, and run the same program.

```sh
npx tsx read.ts broken.muro
```

```text
5 spaces / 7 boundaries
  /L1/ldk  ldk  14.40 m2
  /L1/hall  hall  7.20 m2
  /L2/bed  bedroom  14.40 m2
  /L2/hall  hall  7.20 m2
  error OPN05 line 29 — There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L2/bed | /out)
not consistent
{
  type: 'ldk',
  at: [ 'X1', 'Y1', 'X2', 'Y2' ],
  attrs: { daylight: 1, floor: 'オーク', name: 'LDK' }
}
```

**A diagnostic does not stop the model coming back.** Structural-consistency diagnostics do not halt parsing — areas and canonical JSON come out regardless.

A missing path stops parsing. Save the single word `space` in `syntaxerr.muro`.
`parseFile` throws a `SourceError` with the file, line number and message.

```ts
import { SourceError } from "@kensnzk/koyu";
import { parseFile } from "@kensnzk/koyu/node";

try {
  parseFile("syntaxerr.muro");
} catch (e) {
  if (!(e instanceof SourceError)) throw e;
  console.error(e.message);
}
```

```text
…/syntaxerr.muro:line 1: space requires a path
```

## Onward

Next, [use editor buffers or run an assessment](../howto/embed-in-a-program.md). Look up [functions by module](../reference/api/functions.md), [geometry](../reference/form/index.md), [diagnostics](../reference/diagnostics/index.md), [canonical JSON](../reference/json/index.md) or [MCP tools](../reference/mcp/index.md).
