# Share geometry across the building and its local details

Rooms, levels and their boundaries remain the inputs to general plans,
sections, elevations and solids. Resolve grid endpoints and level
references before fitting a path or a surface. A path's intermediate
coordinates use its local frame so the same path can be reused on
rotated grids. Changes in the occupied floor or ceiling belong to the
building even when they affect only part of a room.

Use the same line, arc and cubic operations in local drawings. Place a
detail on a named host and limit its effects to explicit bindings and
replacement intervals. Reject conflicting claims. This lets an author
coordinate a joint across views without modelling every material in
three dimensions. Directional stairs remain sufficient for a simple
flight. Paths and construction details are optional.

The new building rules require muro 2.0.0. Accept the short spelling
2.0 with the same rules and preserve the declared spelling in canonical
JSON. An older building keeps its original interpretation. Compare
opening intervals and placement defaults when migrating from 1.9.
