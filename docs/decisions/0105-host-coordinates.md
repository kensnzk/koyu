# Place fixed details in the host frame

A fixed grid station can still intersect a beam after the beam moves.
An intersection check cannot establish that the connection moved with it.

Use a numeric triple on the existing top-level attachment in the pending
muro 2.1.0 release. The host determines the plan axes, level and sampled
height. A second local point defines a segment. Keep explicit grid
locations for independent stations. Retain boundary, stair and path
stations, and the separate placement of loose components.

Store normalized local coordinates in the existing placement fields.
Only Form resolves world coordinates. Moving a host changes its own
source record and the derived position. No migration is needed for
released files. The museum placements use the new frame and keep their
world geometry. The expected changes are the written coordinates,
local readings, profile ordinates and placement datums.
