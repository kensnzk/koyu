# Save composed building edits with consistency errors by default

Moving a space between layers can temporarily leave a boundary without
its referenced space. Refusing the first edit can prevent the next edit
from completing the move. The choice to save intermediate work should
also survive a change to the building's version line.

Keep checking every candidate and returning diagnostics. Save composed
building edits by default across all muro versions. Clients that relied
on automatic rejection from muro 2.0 onward must pass `allowErrors: false`
to preserve that behavior. Composition, target restrictions and drawing
preflight still apply. A rejected write remains an MCP tool error.
