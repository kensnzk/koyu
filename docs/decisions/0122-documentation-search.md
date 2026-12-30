# Use SQLite FTS5 for documentation search

MCP defines how to call a tool. It leaves retrieval and ranking to the
server. Use the SQLite library in Node.js and its default BM25 ranking
instead of maintaining scoring coefficients in koyu.

Index paragraphs with their heading paths so a long section can match
on one relevant passage. Return each section once in SQLite's order.
Keep the published glossary for Japanese terms.

Build the index in memory on first use. This keeps the existing snapshot
as the only packaged copy of the documentation. Loading SQLite at that
point also keeps the other tools available on Node.js builds without it.
