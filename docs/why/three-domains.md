---
title: Separating language, checks and drawing
mode: explanation
---

# Separating language, checks and drawing

Validation and drawing both depend on core. Core can read and
compose a building without either of them.

<a id="what-happens-if-you-do-not-separate-them"></a>
<a id="core--small-clean-frozen"></a>
<a id="validation--may-be-messy-grows"></a>
<a id="presentation-and-build--may-be-messy-gets-more-precise"></a>

## Responsibilities {#the-direction-of-dependency-and-of-growth}

| Component | Owns | Example |
|---|---|---|
| Core | Parsing, composition, identity, diagnostics, geometry, queries and canonical JSON | Derives the rise and going of a stair. |
| Analysis | Observations under a named context | Reports the measured stair dimensions to a rule. |
| Validation | Rules applied to a building under a profile and date | Assesses stair proportions. |
| Drawing | Views, symbols, line weights, dimensions and labels | Draws the steps and ascent arrow. |

Core has no runtime dependencies. The same declarations must yield
[the same geometry](form-must-be-unique.md) in every view. A renderer
can change a symbol without moving the stair. A profile can revise its
threshold without changing how a stair is read. See [check and validate](green-is-not-a-building.md).

## Versions {#there-are-two-version-lines}

The [analysis protocol](../reference/api/functions.md#analysis) identifies results separately from the revision of each analysis. The [muro version](../reference/muro/version.md) selects the meaning of the
building declarations. The koyu package version identifies the processor.
The [drawing entry](../reference/drawing.md) and [canonical JSON](../reference/json/index.md)
each have their own format version.

<a id="next"></a>

**Related** · [Stability](../reference/stability.md) · [Extending attributes](open-vocabulary.md)
