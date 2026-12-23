# 0101. Place a standalone section at an opening anchor

The museum used the same two section contours at each jamb, sill and
head. Recording each path separately made a change to a section depend
on edits to four paths. An independent part drawing also required a
host even when no coordinate referred to it.

In the 2.0.1 trial, accept an unbound detail containing a part if all
coordinates resolve locally. Print this definition through the existing
detail view. A joint still requires its attachment. A bare length or a
line cannot stand in for a standalone part.

Extend the existing use row with an optional at field. A plain use
imports the authored projections. For a section at an opening point,
derive the receiving axes and signs from the existing opening binding.
This preserves the drawing's local dimensions and allows different
anchor names. Keep each placed section local. Inferring a run around
the perimeter would add unrecorded corners and could change the front.

Keep the written reference in canonical rows. Derive transformed
vertices in Form. Older versions keep their binding requirement.
To migrate repeated paths, verify their materials and oriented vertices
before replacing them with references. A profile edit then changes one
definition and all of its placements.
