# Use the official MCP SDK to serve the installed reference

A model needs to find rules before it has a building file. Keep the
existing stdio executable and expose search and section retrieval as
read-only tools. Both use the installed snapshot. A search miss does
not determine feature support or the state of a building.

The TypeScript SDK handles framing, discovery, legacy initialization,
schema validation and tool replies. Its stdio entry checks the opening
revision. Use SDK request middleware to reject conflicting later
revision claims with the same protocol error. Clients must delimit
every message and await replies before closing the pipe. Do not rely
on EOF to complete a message or on replies arriving in request order.

Keep the existing building handlers and JSON Schemas. Report the
supported notation versions with the documentation, since the SDK
does not expose custom fields in the server identity. Bundle the SDK
in the MCP executable alone. The processor and CLI neither import it
nor require the installer to resolve any runtime package.
