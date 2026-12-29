---
title: koyu runs
mode: reference
---

# koyu runs

Lists vertical runs and the dimensions derived from each direction or [named route](../muro/vertical-circulation.md#named-flights-and-landings).

## Usage {#usage}

```text
koyu runs <entry.muro>
```

No flags.

## Output {#output}

One run per line. A run stands **between two levels**, so a stair through three storeys is two lines, not three.

```sh
npx tsx src/cli.ts runs examples/basement/main.muro
```

```text
B2→B1	lift	EV	/B2/ev
B2→B1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B2/ramp
B2→B1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B2/st
B1→L1	lift	EV	/B1/ev
B1→L1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B1/ramp
B1→L1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B1/st
L1→R	lift	EV	/L1/ev
```

Columns are tab-separated and their number depends on the device.

| Column | Contents |
|---|---|
| 1 | `<lower level>→<upper level>`. Just the lower name when there is no upper |
| 2 | The device — `stair` / `ramp` / `escalator` / `lift` |
| 3 | Display name |
| 4 | `rise <n>mm` — the height climbed |
| 5 | `return`, `straight` or `path` |
| 6 | For a stair, `<n> risers of <riser>mm, tread <tread>mm`, repeated with each flight name for `path`. For a ramp or escalator, `slope 1/<n>` |
| 7 | `going <n>mm` — the run length |
| 8 | The space path |

**Only `lift` stops at two columns.** A lift has no steps, no slope and no going, so the path follows the display name directly.

```text
B2→B1	lift	EV	/B2/ev
```

An escalator is reported by slope, not by steps.

```sh
npx tsx src/cli.ts runs examples/complex/main.muro
```

```text
L1→L2	escalator	エスカレーター	rise 6600mm	straight	slope 1/1.5	going 9800mm	/L1/es
```

(An excerpt from this building's full output.)

## When there is no vertical circulation

If none of `stair`, `ramp`, `escalator` or `lift` is declared, it says so.

```sh
npx tsx src/cli.ts runs examples/two-rooms.muro
```

```text
There is no vertical circulation (write stair:N / ramp:N / escalator:N / lift:1 on a space)
```

**Writing a stair boundary (`boundary /a /b type:stair`) alone puts nothing here.** A boundary kind is the relation "these two spaces are joined by a stair", not the form of the stair itself. For the form, write `stair:<direction of climb>` on the stair space. `examples/house` has only the former, so `runs` returns the line above.

## Riser counts and slope checks {#risers}

Named routes retain their specified counts. Directional stairs depend on the rise, enclosure and riser limit. In `examples/basement`, B2→B1 and B1→L1 each rise 3700 mm in 21 risers. Unequal storeys may produce different counts for the same enclosure.

[`check`](check.md) checks consistency. [`validate`](validate.md) applies `koyu.schematic.stair.proportion`, `koyu.schematic.ramp.declared-slope` and `koyu.schematic.escalator.usual-slope`.

## Exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | Always — **including when there is no vertical circulation at all** |
| 1 | It could not be read because of a syntax or composition error |
| 2 | No file path was given (usage is printed) |

Do not read the absence of vertical circulation as a pass. Forgetting to write `stair:` gives exactly the same output.

**Related** · [koyu axo](axo.md)
