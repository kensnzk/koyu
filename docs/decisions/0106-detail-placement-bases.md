# Select the reference for a detail position

A point can coincide with a grid intersection and a column today.
Extending a beam, moving a grid or moving a column can separate these
positions. A distance from the beam end alone loses that distinction.

In the pending muro 2.1.0 grammar, keep the receiving body in `on`.
Use the existing `at` field to distinguish a numeric triple, a grid
pair and a second element reference. Preserve explicit level and path
stations. No released source changes meaning.

Reuse `edge` to select a side when adjacent outlines share several
edges. A contact point or a path station needs a local displacement
independent of the final profile angle. Use `offset` for that pair.
Keep these choices in canonical placements. Derive the world frame
from the fitted bodies and reject missing or ambiguous contacts.
A contact is a station check. It adds neither a physical connection
nor a solid to the building.
