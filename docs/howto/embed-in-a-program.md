---
title: Embed koyu in a program
mode: howto
---

# Embed koyu in a program

Use the [TypeScript API](../reference/api/index.md) to load a model, separate consistency errors from assessment findings and calculate a custom total. For a runnable introduction, see [your first program](../start/first-program.md).

## 1. Install

Use Node 22 or later.

```sh
npm install @kensnzk/koyu
```

## 2. Decide where the model comes from

Choose the [reader](../reference/api/functions.md#root) that fits your inputs. Each returns a `Model`.

| Input | Reader | Module |
|---|---|---|
| Files on disk | `parseFile` | `@kensnzk/koyu/node` |
| Editor buffers or virtual files | `parseFiles` | `@kensnzk/koyu` |
| Custom storage | `parseWith` and a synchronous loader | `@kensnzk/koyu` |
| One string without imports | `parse` | `@kensnzk/koyu` |

## 3. Make one full pass

Load the house, report errors and findings, then total indoor space areas.

```ts
import { checkDiagnostics } from "@kensnzk/koyu";
import { areaM2, isIndoor } from "@kensnzk/koyu/model";
import { assess } from "@kensnzk/koyu/validate";
import { createSchematicRegistry, SCHEMATIC_PROFILE_ID } from "@kensnzk/koyu/validate/builtin";
import { parseFile } from "@kensnzk/koyu/node";

const model = parseFile("examples/house/main.muro");

const errors = checkDiagnostics(model).filter((d) => d.severity === "error");
console.log(`${model.name} — ${model.spaces.size} spaces, ${errors.length} errors`);

// The grounds are named, never inferred: one registry, one profile, one date.
const report = assess(model, {
  registry: createSchematicRegistry(),
  profile: SCHEMATIC_PROFILE_ID,
  context: { schema: "koyu-context/1", asOf: "2026-08-03", values: {} },
});
for (const f of report.findings) console.log(`${f.level} [${f.rule.id}] ${f.outcome.message}`);

let total = 0;
for (const s of model.spaces.values()) if (isIndoor(model, s)) total += areaM2(s) ?? 0;
console.log(`total floor: ${total.toFixed(2)} m2`);

process.exit(errors.length > 0 ? 1 : 0);
```

```text
小さな戸建住宅 — 13 spaces, 0 errors
total floor: 92.75 m2
```

Adapt the `isIndoor` filter to your reporting policy for semi-outdoor spaces, voids or groups by space type or a namespaced key such as `lease.category`. For totals by level, see [`areaSchedule`](../reference/api/functions.md#form).

## 4. Separate errors, findings and incomplete results {#4-do-not-mix-the-two-answers}

```ts
const errors = checkDiagnostics(model).filter((d) => d.severity === "error");
for (const f of report.findings) console.log(`${f.level} [${f.rule.id}] ${f.outcome.message}`);
```

Keep separate exit codes for data errors (`code` and `severity`) and profile findings (`rule` and `level`). An empty `findings` array can also mean that rules could not run. Check `report.summary.state` for `complete` before interpreting the result. See [assessment states](../reference/validate/index.md).

## 5. Catch the load failure

Catch syntax and composition failures before requesting diagnostics.

```ts
import { SourceError } from "@kensnzk/koyu";
import { parseFile } from "@kensnzk/koyu/node";

function load(path: string) {
  try {
    return parseFile(path);
  } catch (e) {
    if (e instanceof SourceError) {
      console.error(`${e.file ?? path}:${e.line}: ${e.raw}`);
      process.exit(2);
    }
    throw e;
  }
}

const model = load("broken.muro");
console.log(model.spaces.size);
```

```text
<absolute path>/broken.muro:2: Undefined grid line name: X1
```

`SourceError.message` includes the position. Use `raw` for custom formatting and keep `line`, `file` and `code` when available.

## Run it in a browser

Pass editor buffers keyed by path.

```ts
import { parseFiles, checkDiagnostics } from "@kensnzk/koyu";
import { svgPlan } from "@kensnzk/koyu/draw";

const model = parseFiles({
  "main.muro": "koyu 1.0\nunit mm\ngrid X 0 3600 7200\ngrid Y 0 4500\nlevel L1 0 h:2400 slab:150\nimport ./L1.muro",
  "L1.muro": "space /L1/a room X1..X2 Y1..Y2\nspace /L1/b room X2..X3 Y1..Y2",
}, "main.muro");

console.log(model.layers, model.spaces.size, checkDiagnostics(model).length);
console.log(svgPlan(model, { level: "L1" }).slice(0, 60));
```

```text
[ 'main.muro', 'L1.muro' ] 2 2
<svg xmlns="http://www.w3.org/2000/svg" width="528" height="
```

Each space triggers `BND08` because its exterior boundary is implicit. Call `parseFiles` again after an edit to compose from the updated buffers. Fetch remote inputs before calling a synchronous loader.

## Query geometry and measurements {#derive-form--never-recompute-it}

Use [`derive`](../reference/form/index.md) for walls, columns, stairs and openings, and `derive(model).slabs` for slabs. Use `svgPlan` or `svgAxo` for SVG and [`doorsBetween` or `neighbors`](../reference/api/functions.md#graph) for circulation.

For daylight or site measurements, call [`runAnalysis`](../reference/api/functions.md#analysis) with `DAYLIGHT_ANALYSIS_ID` or `SITE_ANALYSIS_ID` from `@kensnzk/koyu/validate/builtin`. Supply a registry, profile and context.

## Pin the version

Read `model.version` and compare it with the versions your program accepts.

```ts
import { DEFAULT_LANGUAGE_VERSION, SUPPORTED_LANGUAGE_VERSIONS } from "@kensnzk/koyu";
console.log(DEFAULT_LANGUAGE_VERSION, SUPPORTED_LANGUAGE_VERSIONS.join(" "));
```

```text
1.1 0.1 0.2 0.3 0.4 0.5 1.0 1.1 1.2 1.3 1.4 1.5 1.6 1.7 1.8 1.9 2.0 2.0.0 2.1.0
```

`DEFAULT_LANGUAGE_VERSION` applies to files with no declaration. Use `NEWEST_LANGUAGE_VERSION` for the newest accepted language. Check [language support](../reference/api/index.md#depending-on-a-language-version-rather-than-a-package-range) separately from the package version.

## Send it out as canonical JSON

Use `toCanonical` to store, hash or compare [canonical JSON](../reference/json/index.md). It omits derived walls. Consumers must apply the declared mode when reconstructing geometry.

[Assessment](../reference/validate/index.md) · [CI](../reference/cli/ci.md)
