# Draw the perimeter of each overhead roof on the museum plans

The museum court divides a single overhead roof into adjacent faces.
Stroking each face hides the rooms below it. The example has to print
from the installed CLI without a separate SVG cleanup step.

Use the existing contour operation on consecutive overhead polygons
with the same roof reference. Preserve the winding of holes, distinct
skylight references, line marks and the order of other subjects.
The change affects the plan renderer only. The building, solid faces,
plan entities and drawing syntax retain their existing contracts.
