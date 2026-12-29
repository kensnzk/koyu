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
| [Building notation](muro/index.md) | Declarations, indented lines and their parents |
| [Drawing notation](drawing.md) | A drawing entry, its frames, views, references and print settings |

[Attribute values by owner](muro/attributes.md) · [Defaults](muro/defaults.md) · [Composition across layers](muro/composition.md)

## Checking

| Volume | What it answers |
|---|---|
| [Diagnostic code index](diagnostics/index.md) | What does this `koyu check` code mean, and what do I change? |
| [Assessment rules](validate/index.md) | Inputs, outcomes, findings and profile thresholds |
| [CI procedure](cli/ci.md) | Exit codes, automation and failure reporting |

[Compare `check` and `validate`](../why/green-is-not-a-building.md).

## Running

| Volume | What it answers |
|---|---|
| [The koyu command](cli/index.md) | Arguments, flags, output and exit codes for every subcommand |
| [koyu-mcp](mcp/index.md) | The tool surface an agent touches and the JSON-RPC contract |
| [TypeScript API](api/index.md) | Import paths and [function signatures](api/functions.md) |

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
