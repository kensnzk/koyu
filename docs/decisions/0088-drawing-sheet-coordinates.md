# 0088. Return sheet coordinates with the SVG

Callers placing annotations need the same scale and origin as the drawing.
Inferring them from SVG elements or copying margins ties callers to the layout.

The draw entry point returns the viewport and an SVG matrix from the rendering
pass. Sections and elevations use the projected coordinates of the Form so
the caller applies the viewing direction only once. The string functions
return the SVG from that same result. This adds a presentation API without
changing muro, the Form or canonical JSON.
