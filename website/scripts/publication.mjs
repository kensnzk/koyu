// The canonical documentation lives in docs/. Everything else under docs/ is
// internal and stays internal: ADRs are point-in-time records that are never
// amended and so drift from the truth by design; the log and reviews are
// working notes. They remain in the repository as history — they are simply
// not part of what the site publishes.
const INTERNAL = [
  'docs/decisions/',
  'docs/log/',
  'docs/reviews/',
  'docs/notes/',
];
// Loose .md under docs/ that must not reach the site. This is a DENY-LIST, not
// an inventory: a name stays here after its file is deleted, because nothing
// downstream would catch the file coming back. A loose page that is absent from
// this list is copied to the site and the navigation gate passes — it is
// reachable, so it counts as published and nothing objects. Of the names below
// only checklists.md exists as of 0.21; the rest were deleted on 2026-08-10 and
// are held here so the names cannot be republished by accident.
const INTERNAL_FILES = [
  'docs/checklists.md',
  'docs/policy.md',
  'docs/horizon.md',
  'docs/ifc-coverage.md',
  'docs/ifcx-notes.md',
  'docs/modules.md',
  'docs/terminology.md',
  'docs/writing-architecture.md',
];

export function isInternal(relative) {
  return (
    INTERNAL.some((prefix) => relative.startsWith(prefix)) ||
    INTERNAL_FILES.includes(relative)
  );
}
