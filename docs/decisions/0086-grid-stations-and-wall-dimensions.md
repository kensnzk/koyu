# Identify grid stations by their drawing names and measure wall intervals locally

Inserting a station changes the meaning of subsequent ordinal references. A drawing with stable labels needs a direct reference to each labelled station. Muro 1.9 accepts a name on every coordinate of a family or none. One namespace covers primary and local stations and independent axes. A name identifies the line for comparison. Renaming removes and adds a line. Moving a station changes its coordinate. The direction of increasing coordinates never depends on the labels.

A gap to a jamb should survive changes to an unrelated grid line. Doors, windows and specification intervals select one segment and specify either a centre ratio or a distance to the near edge from one end. Overruns fail. Return stairs retain references and accept independent distances along and across the enclosure. Separate attribute names distinguish a numeric station from a distance.

Read older sources using their declared edition. To migrate, resolve each legacy placement, measure its actual end gap and check that the wall selection is unique. Existing canonical documents keep their bytes. The 1.9 edition uses optional station-name arrays and encodes gaps in the existing position field. Readers must check the language edition before interpreting format 2.0.
