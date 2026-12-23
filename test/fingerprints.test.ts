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

// Spatial mode adds a field only for an explicit opt-in.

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
// Format 2.1 changes only the format value in every example. All Form hashes stay fixed.
const BASELINE: Readonly<Record<string, readonly [string, string, ...string[]]>> = {
  "examples/spatial/main.muro": ["6755a13aaac2255588743250b5dc13adcc19c1b880b01ed3bff93982ffef0981", "c09bd2c29d6f3e1c5d00e19f87cdf3c44966e0317aaac0cce912445577376f02"],
  "examples/basement/main.muro": [
    "98d8146c7469d8acbf51618e0baeddc5187bf68b1a9901f9d03cb8414d2f8bd2",
    "05be7957b394b4812f183667fe72de0c76f613aa3c6bb5d28a3e0af84cbd8c96",
  ],
  "examples/complex/main.muro": [
    "12329ca4acab0eeb09d596fc90e0079d37178ff5379a3a2430992d77df9ea688",
    "d303e4d2221299488b0e2a569e0fd3f9e2355951b4434ce0628cf335c743af40",
  ],
  "examples/house.muro": [
    "faf85fb784ae9519ee3caeeead0df6f329722239f9aeb7e2df50fbcfdbbd8630",
    "cc9ecb27892575d7cb6bc4feff956876473233ce963214e17f052160a09a3478",
  ],
  "examples/house/main.muro": [
    "d3cfc78ab608df4a86830e2404687e73eb53db8493b92c9fc26b14c82cbcd82f",
    "18940ae96d5b965a8ddab362cf2d2cd04209da0e23cb35d5db57f1fc51632566",
  ],
  "examples/joined-library/main.muro": [
    "1955e519b99b0b5f954c65feaf5ed7f2d9f4536c75e3ec01c21988428d23a830",
    "4b85477bb99850358cf84c741cb6a592a35679b3a28b9874568f26a0184089b0",
  ],
  "examples/mansion.muro": [
    "a8940b9723fd8e5f57f9299d2e352ba78c01f6281d41035e856b0d17dfabcb4c",
    "b1cd5c58e04b11964cee4bd5da93a7b95239d03ddac1d8cef7b553f91d6eee99",
  ],
  "examples/office.muro": [
    "2ee3f47813c51b429d928fbbd480e7b58e550978fca55b9daf55da69c38706d3",
    "fab2b6277ba3539e943b8596a16532dd514f832b9b78ad82b0bf332953e7c0ca",
  ],
  "examples/steps/01-one-room.muro": [
    "ca5bab41074dbac2c7a4afe98ac8bd4d0fc7ce8559c91499f0f9cbbd67221e05",
    "f01644d2096c620c63dc5fd3c30199bce6640ffc3a5bfbb141ed0695528547fd",
  ],
  "examples/steps/02-two-rooms.muro": [
    "00af990bb81c9c900f30e2aa2211622a7aaa95639cc005f8d085eea77463313e",
    "0eba0fb048f90f098fa5875fe2c8127df8d68e01c74e9ecb3745771dcbe4e31a",
  ],
  "examples/steps/03-door.muro": [
    "25646c1b4361baceacd4f930ee2a8e512241022403d79a8463330a77da836aca",
    "19381f8a3bcb2e5c86cac2431cc81ebeac190dc87794ffe63712b2f8193d326d",
  ],
  "examples/steps/04-exterior.muro": [
    "32e3e86fbaec46fca98e88cc8d36631a7f9fae12ab26704d7cc35e00aa31131d",
    "c04f165ece16a62be10f4293fbb1b948e63ef9b29ef4b1951a079ccbcdee2297",
  ],
  "examples/steps/05-two-storeys.muro": [
    "a7cb8c5d49bfca5bde790b80b16274faab54fdb84b31c1937b05e8e8a3571015",
    "d4c0a82880f05d127f92948247121b3df1a1a599527690240f7b0ca24c91aace",
  ],
  "examples/steps/06-finished.muro": [
    "a00fc9879c1e61411419b0c755c51d3f70f51b80106f2a09e64ac65dcca32b0b",
    "433b74d5b0ccffb19bce6cc415375236f8e33ecfa9b4139d328a64138e41adc6",
  ],
  "examples/tower/main.muro": [
    "001a34f9ce3379477dbd54c759214c0502ad479357155fea6b5e2193ff9462af",
    "407c13ba39bdb4893e521b9dc09fff753fd7143ef0ac406e9e98c6a834673cb7",
  ],
  "examples/twin/main.muro": [
    "2b0709b22b8f3c93e18e3be3df9225ca483c358c7022eee23d6db94e427f7699",
    "40eb79a688785cad16fc2389030bd14c60b985e6cf682969f02e5ac824ab8483",
  ],
  "examples/two-rooms.muro": [
    "2b151f340abed22c34b5bdc94d151d481945e276bf790e11ea1e6c6937f0ca89",
    "642a6ecea5c4b05f14b14c9a38a6dc44a2b2e808a468b6867eb57471566aa08a",
  ],
  "examples/underground-museum/main.muro": [
    // Grid and contact placements retain their references. The two curve
    // stations now use whole millimetres from the path (under 0.34 mm change).
    // The body and opening arrays retain their previous bytes on both runtimes.
    "cfeb063bd76dbbe71047bafbc1ab928794b4d6bad235040924fb52819db19887",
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
