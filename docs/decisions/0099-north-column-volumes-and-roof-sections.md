# Preserve the survey bearing and fitted geometry in derived outputs

Both plan renderers need the rotation from model +Y to true north.
Use the inverse of the surveyed bearing in both drawings.

The column record retains the storey interval. A roof can split one
column across several planes. Integrate the heights of the fitted
pieces by triangle and group their volumes by column reference.

Fitted roof panels have vertical sides. Apply the same far-side
projection as for ordinary roof panels, preserving the facet identity
so that adjacent pieces of one face can still share a contour.

These corrections leave source syntax, canonical data and solid geometry
unchanged.
