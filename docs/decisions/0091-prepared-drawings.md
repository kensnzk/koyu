# Share derivation within a set of drawings

Drawing several levels and views independently repeats the same building
derivation. Let the caller keep one Form for an unchanged model and one
choice of derivation options. Prepare the vertical bodies only when needed.
Keeping both with the drawing set gives the caller control over their lifetime
without a global cache or an invalidation protocol. Each sheet still computes
its own projection, viewport and SVG.
