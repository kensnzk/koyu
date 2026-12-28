# Tutorial inputs

Each file is a complete stage of the [first building](../../docs/start/index.md).
Run `koyu check examples/steps/06-finished.muro` from the repository root.
Earlier stages intentionally leave exterior boundaries unnamed.

| File | Input introduced |
|---|---|
| [01](01-one-room.muro) | Grid, level and first space |
| [02](02-two-rooms.muro) | A shared edge with no declared boundary |
| [03](03-door.muro) | An opening in the shared wall |
| [04](04-exterior.muro) | Exterior boundaries, edges and daylight |
| [05](05-two-storeys.muro) | Upper level and stair connection |
| [06](06-finished.muro) | Version, names and finish attributes |

To reproduce the unreachable bedroom, omit its boundary to the upper
hall and the indented door from a copy of stage 5. The building still
passes [structural checking](../../docs/reference/cli/check.md).
Use [doors](../../docs/reference/cli/doors.md) with `/L2/bed` and
`/out` to check the route.
