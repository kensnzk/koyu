---
title: koyu light
mode: reference
---

# koyu light

For each space with a region and `daylight:1`, `light` reports effective window area, floor area and their ratio. Use [`koyu validate`](validate.md) to apply the one-seventh rule.

For a [spatial model](../muro/mode.md), the command reports on stderr that daylight is unevaluated and exits 2.

## koyu light arguments {#arguments}

```text
koyu light <entry.muro>
```

Takes one entry path.

## koyu light flags {#flags}

None.

## koyu light output {#output}

The [daylight example](../../howto/windows-and-daylight.md#check-it) prints one line per room in scope, then a summary.

```sh
koyu light daylight.muro
```

```text
  /L1/a	Room-A	window 5.72 m2 / floor 16.20 m2 = 1/2.8
  /L1/b	Room-B	window 2.86 m2 / floor 16.20 m2 = 1/5.7
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

Tabs separate the path, display name and measurements. The ratio `1/2.8` means the floor area is about 2.8 times the effective window area.

## Windows without a height {#windows-without-h}

Remove `h:2200` from the first window and run the command again. The window has no resolved height, so `light` omits it from the sum and flags the incomplete measurement.

```text
  /L1/a	Room-A	window 0.00 m2 / floor 16.20 m2 = no window ⚠ windows without h: are not counted
  /L1/b	Room-B	window 2.86 m2 / floor 16.20 m2 = 1/5.7
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

`no window` means the sum is zero. If the line also carries a missing-height warning, the effective area shown is a lower bound.

## Scope is never inferred from the type

Only `daylight:1` selects a space with a region. The space type has no effect. If no space qualifies, the command prints a message and exits 0.

```sh
npx tsx src/cli.ts light examples/office.muro
```

```text
Nothing is in daylight scope (write daylight:1 on the rooms to be judged)
```

## Effective window area {#it-is-a-rough-judgement}

Windows facing the exterior or an uncovered semi-outdoor space count in full.
For a [covered semi-outdoor space](../../howto/windows-and-daylight.md#daylight-borrowed-through-a-semi-outdoor-space), the factor is 0.7.
Windows facing indoor spaces contribute nothing and trigger no missing-height warning.

## koyu light exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | Measurement completed, even with no windows or no spaces in scope |
| 1 | The input could not be read |
| 2 | Missing file path or daylight unevaluated in spatial mode |

A room in scope with no windows has zero effective window area. The exit code gives no daylight verdict.

## Daylight assessment {#its-relation-to-validate}

For [CI](ci.md), run `validate` with the schematic profile. A `koyu.schematic.daylight.ratio` violation makes it exit 1.

<a id="see-also"></a>

**Related** · [koyu stats](stats.md) · [.muro reference](../muro/index.md) · [The koyu command](index.md)
