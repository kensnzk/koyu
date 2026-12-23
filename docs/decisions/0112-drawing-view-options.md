# Distinguish drawing files that use new view options

A reader loads the whole set before selecting a sheet. An unknown view
option anywhere prevents a reader from printing even an unchanged page.
Drawing 1.1.0 identifies the additional roof, ceiling and stair plan
options. Keep both earlier headers for their existing grammar and reject
newer imports even when a file has already been loaded by another path.
Use this same check for file reads and proposed MCP writes. A building
version alone cannot identify the options used in a drawing set.
