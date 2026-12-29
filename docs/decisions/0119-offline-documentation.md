# Package the published Markdown with each release

A link to the public site can lead to a newer rule than the one the
installed processor implements. A package version can also remain
unchanged across several commits before the next release.

Build one snapshot from the site's published sources. Store each page
once, address sections by their public path and anchor, and retain the
line ranges of child headings and examples. This keeps tables, code and
results together. The site's search index loses Markdown structure and
omits some headings. A hosted archive would require network access.

Only a clean checkout at the matching release tag supplies a package
version for lookup. Other builds identify the commit or local content.
Do not substitute another version. Link to a commit only when it
identifies the source. The building, drawing and canonical format
versions describe different contracts.

Compare the installed snapshot with its source and the rendered site
with the section index. The reader is internal. This decision changes
neither the building model nor the tools advertised by koyu-mcp.
