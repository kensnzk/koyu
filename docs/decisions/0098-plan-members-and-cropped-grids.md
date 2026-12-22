# Select floor-level marks and bound grid strokes before printing

A below-cut classification includes both visible projections and members
under the floor. Select the latter by member top and storey datum in the
shared building plan marks. Keep the classification for other consumers.
A spatial model can omit floors, so its member projections remain available.

A small plan crop can contain a full building grid at detail scale. Chrome
can expand every dash into a filled polygon before clipping the page.
Limit dashed strokes to the paper crop plus the stroke margin. Trim whole
periods at the start to preserve the dash phase. Skip an unfilled site outline
when every edge misses the crop, allowing for the stroke and joins.
Keep the viewport clip for the final edge and leave grid bubbles at
their full-view positions.
