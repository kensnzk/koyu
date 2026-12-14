# 0089. Draw the perimeter of partitioned faces

Stroking each piece of a wall draws lines along the sides of a window that
extend beyond the opening. Separate fills can also leave hairlines in a room.

Trace shared edges in projected millimetres before applying the sheet matrix.
Split partial edges at existing vertices and cross paired, opposite edges to
trace the remaining contours. Opposite winding preserves holes in SVG.
Keep the Form pieces for analysis and preserve the order of painted subjects.
A plan boundary reference can span several walls, so use the panel's own
segment when joining its pieces.
