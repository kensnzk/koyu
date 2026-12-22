# Version drawing sets independently of buildings

Several sets of sheets can describe one building. Put paper, frames,
view selection, detail visibility, language and schedule columns in a
`drawing 1.0.0` entry. It points to a building and can import reusable
frames. A change in presentation must leave canonical building data
and the derived form intact.

Use the same drawing loader and renderer in the Node API, CLI and MCP.
Compare resolved settings and issued pages separately. Preflight checks
the dimensions in printed geometry against the selected model and
scale. Styling such as the pen width cannot establish an opening size.
Keep PDF tools optional for callers that only need SVG.
