---
title: How plans are generated
mode: explanation
---

# How plans are generated

A plan shows the building at a chosen height, plus features visible
above and below that height. It also shows movement, such as a door swing.

<a id="the-cut-is-an-input-not-part-of-derivation"></a>

## Cut height and visibility {#which-is-why-form-is-a-classified-2d-set}

The default cut is 1200 mm above the floor. Raising the cut past a window
head changes which part of the wall the plane crosses. With the same
model and options, [derivation](form-must-be-unique.md) gives every
renderer the same [plan entities](../reference/form/plan.md#entities),
including their geometry, classification and subject.

<a id="the-four-things-a-cut-cannot-produce"></a>

## Projections and symbols

<a id="1-door-swings"></a>

**Door swings.** A swing arc shows the path of the door leaf as it opens.

<a id="2-the-projection-of-voids-above"></a>

**Voids.** The storey below shows the derived outline of the void above.
If a diagonal boundary trims the void, the projection follows the trimmed
outline.

<a id="3-the-cut-line"></a>

**Stair breaks.** Where the cut crosses a stair, the plan supplies one
segment across the width of the run. A renderer can mark it with two
oblique strokes. It can place a direction symbol at the supplied anchor.

<a id="4-the-descending-run"></a>

**Descending runs.** A [matching ascending run](../reference/form/plan.md#ascending-and-descending-runs)
hides the portion it covers. Without a match the whole descending run
is visible.

## Walls and openings {#a-wall-is-a-run-of-intervals-with-holes-in-it-from-the-start}

Openings divide the wall into intervals. Each interval has its own
vertical extent, including any wall below a sill or above a head.
The plan classifies each interval against the cut height. The SVG wall
bands match the intervals crossed by the plane.

## Vertical sections {#and-a-section-is-not-a-slice}

A [section](../reference/form/section.md) uses the plane and viewing
direction to separate cut geometry from what lies beyond it. It omits
geometry on the viewer's side. The same wall intervals leave openings
visible in the far wall.

<a id="do-not-confuse-what-cannot-be-drawn-with-what-cannot-be-written"></a>

A view can omit a feature that muro accepts. See the [plan output](../reference/cli/plan.md)
for the features the renderer displays.

<a id="next"></a>

[Form — what derivation returns](../reference/form/index.md)
