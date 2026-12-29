---
title: Reference
mode: reference
---

# Reference

For a first building, follow the [tutorial](../start/index.md).
For a specific task, use the [how-to guides](../howto/index.md).

## Writing

| Volume | What it answers |
|---|---|
| [Drawing notation](drawing.md) | A drawing entry, its frames, views, references and print settings |
| [Every .muro construct](muro/index.md) | How is this word spelled? What may it carry, and what happens if you leave it out? |

One page per declaration: `space`, `zone`, `boundary`, `door`, `window`, `column`, `import`, `over`/`drop` and the rest. Each declaration's page owns its attributes and defaults; rules that span layers live in [composition](muro/composition.md).

## Checking

| Volume | What it answers |
|---|---|
| [Diagnostic code index](diagnostics/index.md) | What does this `koyu check` code mean, and what do I change? |
| [koyu validate](validate/index.md) | Architectural judgement under a named profile. **Not what `check` guarantees.** |

[Compare `check` and `validate`](../why/green-is-not-a-building.md).

## Running

| Volume | What it answers |
|---|---|
| [The koyu command](cli/index.md) | Arguments, flags, output and exit codes for every subcommand |
| [koyu-mcp](mcp/index.md) | The tool surface an agent touches and the JSON-RPC contract |
| [TypeScript API](api/index.md) | The public names of `@kensnzk/koyu` and the entry points |

## What comes out

| Volume | What it answers |
|---|---|
| [Form](form/index.md) | How a written composition becomes one unambiguous form. Derivation constants and tolerances |
| [Canonical JSON](json/index.md) | The machine form: the byte-level norms and the stability rules |

## The extent of the promise

| Page | What it answers |
|---|---|
| [What check guarantees](scope.md) | What a green `check` means, and what it does not |
| [Frozen surfaces](stability.md) | What you may depend on across versions. The language version and the implementation version |
| [Identity](identity.md) | `uid` — where you may write it, when you need it, what it guarantees |
| [What koyu does not hold](not-held.md) | What is deliberately impossible |

If a word is unfamiliar, see the [glossary](../glossary.md).
