---
title: Determinism of derivation
mode: explanation
---

# Determinism of derivation

With the same derivation options, two models with byte-identical
[canonical JSON](../reference/json/index.md) must yield the same geometry.
Tests compare the canonical data before comparing the forms.

<a id="uniqueness-is-a-predicate-not-a-sentence"></a>

```text
toCanonical(a) === toCanonical(b)  ⟹  derive(a) ≡ derive(b)
```

<a id="structure-carries-the-guarantee-first"></a>

## Placement rules

- A [wall](boundary-is-a-relation.md) follows the common edge of its spaces.
- An explicit [column](../reference/muro/column.md) centre replaces an array
  candidate at its base crossing. The first of several coincident explicit
  centres wins.
- A directional stair derives its riser count from the finished rise and
  riser limit. A [named flight](../reference/muro/vertical-circulation.md#named-flights-and-landings)
  supplies the count. Flight length and count determine the going.

## Boundary order {#derivation-rules-carry-order-too}

Successive cuts can change the area of a region. The processor applies
them in canonical boundary order, so reordering boundary declarations
preserves the area. It sorts segment endpoints before cutting so that
reversing a segment also preserves the positions of its openings.

## Missing dimensions {#no-invented-defaults}

Written values take precedence over [derivation defaults](../reference/form/constants.md).
When a required dimension has neither, koyu omits the affected geometry.
For example, [SUF01](../reference/diagnostics/suf.md#suf01) identifies
a missing effective ceiling height in building mode.

<a id="several-forms-may-come-out-is-wrong"></a>

## Geometry and drawing style {#form-carries-no-appearance}

`Form` records coordinates, dimensions, orientations, subject identities
and plan classifications. Renderers choose line weights, symbols and type.
Tests check that the wall bands in a plan match the cut wall intervals in
`Form` and that drawing code uses the shared geometry.

<a id="next"></a>

**Related** · [Form — what derivation returns](../reference/form/index.md) · [How plans are generated](plan-is-not-a-section.md)
