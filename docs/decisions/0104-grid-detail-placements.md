# Grid placement of local details

A roof aperture, a floor step and a column face can lie away from any
room boundary. Requiring a fictitious boundary makes those locations
depend on unrelated spaces. A separate instruction per building element
would repeat the same projection, selection and checking rules.

In muro 2.1.0 the existing attachment takes grid coordinates at top level.
A directed segment supplies a frame. A point uses an optional rotation.
The host reference resolves after fitting. An area can restrict the
selection or supply a component footprint. Only an explicit binding can decide an unset room, area, level or roof
dimension. The same conflict check handles all attachments. Named paths
and area perimeters supply tangents without additional host instructions.
Wall and stair rows retain their own station rules. No migration is
required for earlier files. Only written placements enter canonical data.

Plan and ceiling views share model axes. Visibility determines which
surface receives the plan marks. A joint can trim the selected body in
a cut. Remaining overlaps deserve review because a local section cannot
prove a collision in three dimensions.
