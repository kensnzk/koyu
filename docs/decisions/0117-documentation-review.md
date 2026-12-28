# Check reference updates across the entire change

The old checks could confirm a tool name or a diagnostic and still
accept an omitted argument, a wrong total or a stale example. Checking
only files under docs/ also misses the case where a change in src/
needs a page and its author updates none.

Compare the change against its base. Require a published reference edit
for each affected source area. Allow a change that preserves the contract
to cite regression evidence in a new decision. A schema change always
needs a reference edit. A release number alone uses the release checks.
A file match establishes coverage of an area. Readers still have to
verify relevance and meaning.

Use the same publication exclusions for the site, example checks and
deployment decision. Check public imports and MCP arguments against
their declarations. Replay representative outputs and the caution policy
instead of checking just their syntax. Keep the history and review
material outside the published set.

The alternative of requiring any change under docs/ would count a new
decision alone. Requiring a rewrite of every page for an internal
refactor would encourage edits that communicate no change in behavior.
