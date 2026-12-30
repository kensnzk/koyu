# Read equivalent names from published tables

A reader may know a measurement by an abbreviation, another spelling
or a translated name. Looking up a single translation misses other
phrases used for the same measurement.

Index the published text directly. Collect the phrases in each `Term`
cell and let any name in that row search those phrases together.
The `Other names` column can include an abbreviation that would be
ambiguous in ordinary prose. For example, searching for FAR should
find the floor area ratio without also searching for the word *far*.

Keep the search independent of the language or location of a table.
Use the documentation inventory to review vocabulary in context.
Co-occurrence alone cannot establish equivalence. SQLite FTS5 retains
its default ranking, and each result quotes the published source.
