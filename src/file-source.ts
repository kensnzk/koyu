import { readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Model } from "./core/model.js";
import { parseWith } from "./core/parse.js";
export { componentSvgFiles } from "./draw/component-files.js";

/** Resolve imports relative to their declaring layer. */
export function parseFile(filePath: string): Model {
  return parseFileWith(filePath);
}

/** Validate an edit in memory without writing a layer. */
export function parseFileWith(
  filePath: string,
  overlay?: (absPath: string) => string | undefined,
): Model {
  return parseWith((from, ref) => {
    const spelled = from === undefined ? resolve(ref) : resolve(dirname(from), ref);
    // Resolve disk identity across symlinks and case variants.
    let key = spelled;
    try {
      key = realpathSync.native(spelled);
    } catch {
      /* not on disk yet — the spelling is the identity */
    }
    // The overlay answers to either spelling — the MCP gatekeeper matches on the resolved one
    const src = overlay?.(spelled) ?? overlay?.(key) ?? readFileSync(key, "utf8");
    return { key, src };
  }, filePath);
}
