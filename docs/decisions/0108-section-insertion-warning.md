# Report a retained opening on a selected section

A cut across both faces can encounter different profiles at different
heights. The ordinary opening is a valid cut, but the author needs to
know that the requested detail is absent. Only the section calculation
knows why it kept the opening. Report that decision there and include
the replacement bounds so the sheet can ignore a crop that misses it.

Use the existing drawing warnings and standard error during printing.
Building checks have no cutting plane. Adding a building diagnostic or
changing the drawing would give the wrong scope. A section callback
leaves model data, geometry, output files and exit codes unchanged.
