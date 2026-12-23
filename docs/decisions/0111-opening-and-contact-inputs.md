# Resolve the dimensions and axes that each placement reads

A joint can set wall thickness after the parser has resolved an opening.
Read the joint's thickness after composing layers and before evaluating
the opening. Keep the decision on the joint so a second owner still
causes a conflict and canonical JSON retains the written source.

A shared edge determines the direction of the detail even if either room
has several grid frames. Resolve room coordinates only for local positions
and for a point contact that takes its direction from the first room.
Choosing an arbitrary frame there would make range order affect geometry.
