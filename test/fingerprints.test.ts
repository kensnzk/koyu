// The meaning of every bundled building, pinned across the 0.18.0 surface cutover.
//
// The whole public API moved in 0.18.0 — entry points, the validation contract, the CLI. None of
// that was supposed to change what a `.muro` file *means*. These hashes were taken from the
// implementation at `v0.17.0`, before any of it was touched. Every re-baselining since is written
// out below, with what it moved and what it left standing.
//
// A failure here is therefore never "update the hash" on its own. It is a bug, or a language
// change, or a deliberate change to the rules of derivation — and the last two need their own
// decision recorded and their own version moved before the table is rewritten.
//
// **The two columns do not fail for the same reasons.** The canonical hash also moves when the
// *format* version moves, because `koyu-canonical/x.y` is the first key of every document and so
// sits inside the bytes — that is a change of spelling, not of meaning, and it moves every example
// at once. **The Form hash is the shape**, and it moves only when the shape really moved: because
// the building was edited, because the language reads it differently, or because a rule of the
// derivation was deliberately changed. So: every canonical hash moved and no Form hash did is a
// format bump; one canonical hash moved is that example being edited; **Form hashes moving while
// every canonical hash stands still is the derivation being changed, and it has to be able to name
// the rule.**
//
// Earlier canonical re-baselines include two under ADR-0057: once for every
// example, when `koyu-canonical/1.1` became `1.2`; and once for `tower` alone, when it was given
// an `origin` and an `azimuth`. Another was `1.2` becoming `2.0`, when the version key was
// renamed from `koyu` to `muro` — the key names the language, and the language is muro. **A
// renamed key is a major**, which is the rule that decides the number and was the one thing the
// change first got wrong.
//
// **The Form column was not touched by any of those** — not by a format bump, not by tower
// gaining a frame, and not by muro 1.3. That is the machine's proof that neither the frame nor the
// spelling of a key reaches the meaning of a building. The format change was measured the
// same way: every canonical hash moved and no Form hash did, which is the
// signature of a format bump and of nothing else.
//
// The muro 1.3 re-baseline retires `use` (ADR-0061), and it is the first where the
// examples themselves were edited rather than re-spelled: the version line moved to `muro 1.3`
// and `use:` declarations became `lease.category:`, with redundant `use:parking` values dropped
// because the type position already said `parking` or `ramp`. It reads:
//
//   canonical moved  — exactly the entries that were edited
//   canonical held   — steps/01 to steps/05, which write no version line and no `use:`
//   Form held        — every entry
//
// **Both halves are load-bearing.** The tutorial stages that held are the promise of stability.md measured
// rather than asserted: retiring a key changes nothing for a file that does not write it, down to
// the byte. The Form column says the edited examples did not change either — declarations were
// rewritten and no building became a different building.
//
// **A later re-baseline is the first that moves the Form column, and it is the derivation
// moving, not the language.** Walls were thickened about their centre lines and left there, so the
// corner of every junction belonged to neither of the two walls that met at it — four holes in
// `examples/two-rooms.muro` and many more in `examples/complex`. The join is now derived, and the body of
// every wall that meets another moved with it. It reads:
//
//   canonical held   — every entry
//   Form moved       — every example in which two walls meet
//   Form held        — steps/01, one room with no boundary written, so no wall at all
//
// **A canonical column that did not move by a byte is what says this was not the language.** No
// source text is read differently; what changed is what koyu derives from the same reading, and
// the rules of derivation are a surface of their own (docs/reference/stability.md). The one
// example that held is the measurement of that claim rather than the assertion of it: an example
// with no wall in it cannot have a wall junction, and it did not move.
//
// **The muro 1.4 re-baseline inverts the exterior default (ADR-0065)**, and it moves
// both columns for different reasons — the first that does. Up to 1.3 a face onto the outside got
// no wall unless a `boundary` to a region-less space was written; from 1.4 it is a wall, and what
// a declaration adds is the name of what it faces. It reads:
//
//   canonical moved  — the entries carrying a version line, `muro 1.3` → `1.4`
//   canonical held   — steps/01 to steps/05, which write none
//   Form moved       — steps/01 to steps/03, and nothing else
//   Form held        — every finished building among them
//
// **The Form column is the whole measurement.** A rule of derivation changed, and the shape of
// the complete buildings — including the largest bundled examples — did not move by a
// byte. It could not: every one of them had already written a boundary to the exterior for every
// run of every perimeter, so there was nothing left for the new default to do. The entries that
// moved were the first stages of the tutorial, where the outside has not
// been reached yet. That split is the claim of this change measured rather than asserted: **it
// fills holes and touches nothing else.**
//
// **The muro 1.5 re-baseline adds explicit opening operations (ADR-0068).** Entry files that
// declare the newest version move in the canonical column because that declaration is part of the
// bytes. Early tutorial stages still omit it and hold. The only Form change is that
// `examples/house/main.muro` changes its gate asset from the generic `hinged` operation to the
// explicit `gate-hinged` operation, adding that source fact and no building geometry.
//
// **The following re-baseline completes those opening operations before muro 1.5 ships.** Existing
// vehicle shutters become `rolling-shutter`; a full-height bypass sash becomes `sliding-bypass`;
// and an automatic entrance is narrowed to fit its supporting boundary. The opening names touched
// by that migration are brought into the repository's English authoring policy at the same time.
// Their canonical bytes and derived opening classifications therefore move deliberately under
// ADR-0070 and ADR-0071.

// Muro 1.6 keeps canonical format 2.0. Only explicit source version declarations
// change existing canonical fingerprints; every existing Form fingerprint is retained.

// G60 measures the changed receiving floors under connected ramps and escalators.
// Every other solid and the canonical bytes of basement, complex and twin are unchanged.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { toCanonical } from "../src/index.js";
import { derive } from "../src/form.js";
import { parseFile } from "../src/parse-file.js";

const root = fileURLToPath(new URL("..", import.meta.url));

/** entry → [canonical SHA-256, Form SHA-256]. Both columns were first measured at v0.17.0 */
// Muro 2.0 applies written sills. The house and twin entries also limit the affected windows to the host wall height.
// FormOpening.asset identifies the type in 2.0. Removing just that field reproduces the earlier Form hashes.
// In the 2.0 experiment, a partial void removes the lower ceiling
// within the shared footprint. Only house (both entries), complex and
// twin have this change to rooms, slabs and plans. No canonical data moves.
// In 2.0, a rail joins only within its own height. This splits the
// affected returns in complex, house (both), mansion, office, tower
// and twin. The canonical column is unchanged.
// In 2.1.0 the version headers change. Only the museum Form adds opening inputs
// and part spans. The placed shapes, marks and building bodies are unchanged.
const BASELINE: Readonly<Record<string, readonly [string, string, ...string[]]>> = {
  "examples/spatial/main.muro": ["d53ca1f51d76e8112301d9c70f43db3162de44016e0af02668098a1de70a05c6", "c09bd2c29d6f3e1c5d00e19f87cdf3c44966e0317aaac0cce912445577376f02"],
  "examples/basement/main.muro": [
    "e2826a74129b1ef64d87ab9ca6e7e735d39f21efa2df58ad174995468ad49c20",
    "05be7957b394b4812f183667fe72de0c76f613aa3c6bb5d28a3e0af84cbd8c96",
  ],
  "examples/complex/main.muro": [
    "68a435a1efe5fc0d26f22cfef85b8417d31f992b74ab9f697957954db98f26a0",
    "d303e4d2221299488b0e2a569e0fd3f9e2355951b4434ce0628cf335c743af40",
  ],
  "examples/house.muro": [
    "ff30a39265851839e3681bb782951af7cf6e160b12145a2b95f70cb6f9119ae1",
    "cc9ecb27892575d7cb6bc4feff956876473233ce963214e17f052160a09a3478",
  ],
  "examples/house/main.muro": [
    "8d9ce0912c065f258d5ad269bcb469660544c207e1bac4e165beaafd4ae16fce",
    "18940ae96d5b965a8ddab362cf2d2cd04209da0e23cb35d5db57f1fc51632566",
  ],
  "examples/joined-library/main.muro": [
    "57cfe235c694c22e5c3d21eb04e34583517dd7e874218e484591182244a4d7fc",
    "4b85477bb99850358cf84c741cb6a592a35679b3a28b9874568f26a0184089b0",
  ],
  "examples/mansion.muro": [
    "6028ac0cdd92e4b1aeb7c52195d1e0beafcd44ea96700d0927f2e5c383119616",
    "b1cd5c58e04b11964cee4bd5da93a7b95239d03ddac1d8cef7b553f91d6eee99",
  ],
  "examples/office.muro": [
    "3a2c95e5b8675d05b3299ab671ca158266e96c3e136aaf4630f7033be16605a4",
    "fab2b6277ba3539e943b8596a16532dd514f832b9b78ad82b0bf332953e7c0ca",
  ],
  "examples/steps/01-one-room.muro": [
    "4c23e5f10c4b43bb8dacd5220d6e3c7035bd79bb2f8a205f07bcb23f54e85b8d",
    "f01644d2096c620c63dc5fd3c30199bce6640ffc3a5bfbb141ed0695528547fd",
  ],
  "examples/steps/02-two-rooms.muro": [
    "6a192e4647735d60491423954f17a1703718e974815529e7543abbf1001606fc",
    "0eba0fb048f90f098fa5875fe2c8127df8d68e01c74e9ecb3745771dcbe4e31a",
  ],
  "examples/steps/03-door.muro": [
    "5a167a7ea8a494f15a624e19adeb8a26f52b6cdbb78a03b9f124e219f431ece7",
    "19381f8a3bcb2e5c86cac2431cc81ebeac190dc87794ffe63712b2f8193d326d",
  ],
  "examples/steps/04-exterior.muro": [
    "d8ad1921e9c9b9f68ff723f3be532a24ec0b23439c9e436de17b2d5cb9827045",
    "c04f165ece16a62be10f4293fbb1b948e63ef9b29ef4b1951a079ccbcdee2297",
  ],
  "examples/steps/05-two-storeys.muro": [
    "f93bed0140c709240db501e08b5c4a9dd1863fa6e50e4a81e7ac5b485b5b96a5",
    "d4c0a82880f05d127f92948247121b3df1a1a599527690240f7b0ca24c91aace",
  ],
  "examples/steps/06-finished.muro": [
    "df86001519a941a42d376dfb6ff993b699bc35e0b973e6ad87dcca52b4b0ea84",
    "433b74d5b0ccffb19bce6cc415375236f8e33ecfa9b4139d328a64138e41adc6",
  ],
  "examples/tower/main.muro": [
    "a2f04aea92d0e6c25f109a7252f72b278e1595f7d624c78d8c07db9627e7caf3",
    "407c13ba39bdb4893e521b9dc09fff753fd7143ef0ac406e9e98c6a834673cb7",
  ],
  "examples/twin/main.muro": [
    "a2f7987f425f9a008f05f733225520fc4c124cb66f5088380b161e7df8de8cdf",
    "40eb79a688785cad16fc2389030bd14c60b985e6cf682969f02e5ac824ab8483",
  ],
  "examples/two-rooms.muro": [
    "bec72180c69754a6db3f049dc77f345c127657dd091069696f48c1c0f520beeb",
    "642a6ecea5c4b05f14b14c9a38a6dc44a2b2e808a468b6867eb57471566aa08a",
  ],
  "examples/underground-museum/main.muro": [
    // Grid and contact placements retain their references. The two curve
    // stations now use whole millimetres from the path (under 0.34 mm change).
    // The body and opening arrays retain their previous bytes on both runtimes.
    "5a8c777d84fec8848dcfe28bda636e36d9b3d814b6855c4bbf0701b71fb88929",
    // Node 22 and Node 24/26 differ by at most 3e-11 in the derived numbers,
    // starting at the curved skylight. Pin both full outputs without rounding.
    "69e5c242188171a16e9e37c13f2db9f88d47724e1cacdd614b91c82f308c82aa",
    "06efc298d33c9d0666d5081358e964dc4c4416628235272fe524c922ed36a6bc",
  ],
};

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

test("meaning is preserved: every bundled example keeps its pinned canonical and Form hash", () => {
  const moved: string[] = [];
  for (const [entry, [canonical, ...forms]] of Object.entries(BASELINE)) {
    const model = parseFile(`${root}${entry}`);
    const actualCanonical = sha256(toCanonical(model));
    const actualForm = sha256(JSON.stringify(derive(model)));
    if (actualCanonical !== canonical) moved.push(`${entry}: canonical ${canonical} → ${actualCanonical}`);
    if (!forms.includes(actualForm)) moved.push(`${entry}: Form ${forms.join(" or ")} → ${actualForm}`);
  }
  assert.deepEqual(
    moved,
    [],
    "the meaning of a bundled example moved during an API change:\n" + moved.join("\n") +
      "\nThis is not a hash to update — either it is a bug, or the language version must move.",
  );
});

test("the fingerprint table covers every bundled entry", () => {
  // Entry files are root examples, tutorial steps, and main.muro in a composed example directory.
  // Derive that inventory from the filesystem: a hand-written total would drift with the examples.
  const examples = join(root, "examples");
  const entries: string[] = [];
  for (const entry of readdirSync(examples, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".muro")) {
      entries.push(`examples/${entry.name}`);
      continue;
    }
    if (!entry.isDirectory()) continue;
    if (entry.name === "steps") {
      for (const step of readdirSync(join(examples, entry.name))) {
        if (step.endsWith(".muro")) entries.push(`examples/steps/${step}`);
      }
      continue;
    }
    if (existsSync(join(examples, entry.name, "main.muro"))) entries.push(`examples/${entry.name}/main.muro`);
  }
  assert.deepEqual(Object.keys(BASELINE).sort(), entries.sort());
});
