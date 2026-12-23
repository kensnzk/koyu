# 0100. Derive opening views from a single profile

A constant section through an opening should require one path. Repeating
the path in plan creates a second independent width and depth. Extending
every local mark also creates false elevation overlaps between components
at different depths.

In muro 2.0.1 the block form declares a shared part. A single profile
uses the bound opening span unless `extend` gives a smaller or larger
interval or keeps the path local. Inline parts and explicit pairs retain
their views. Keep annotations as references to the resulting vertices.
A profile supplies drawing cuts only.

Evaluate input dimensions once from the placement over the type, then
apply the detail binding. Retain written inputs in canonical differences
and warn about competing dimensions. This keeps a shared detail usable
at different widths without introducing a second opening declaration.

Earlier headers retain their semantics. When changing the header, check
each single-profile block and add `extend local` where the old drawing
was intentional. Compare the opening schedule and both cuts.
