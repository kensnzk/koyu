import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { SourceError, usesMuro2 } from "./core/model.js";
import { check } from "./core/diagnose.js";
import { tokenize } from "./core/parse.js";
import { headerVersion } from "./drawing-file.js";
import { drawingVersion, previousDrawingVersion } from "./draw/view-fields.js";
import { checkDrawings, loadDrawingSet, parseFileWith } from "./parse-file.js";

function drawingHeader(content: string) {
  for (const line of content.split(/\r?\n/)) {
    const text = line.trimStart();
    if (text && !text.startsWith("#")) return /^drawings?(?:\s|$)/.test(text);
  }
  return false;
}

function drawingEdition(content: string) {
  for (const [i, line] of content.split(/\r?\n/).entries()) {
    const tokens = tokenize(line, i + 1);
    if (tokens.length) return headerVersion(tokens);
  }
}

// A malformed header has no valid version to preserve. The candidate
// still has to load and pass preflight through the selected entry.
function storedEdition(target: string) {
  try { return drawingEdition(readFileSync(target, "utf8")); }
  catch (error) {
    if (error instanceof SourceError) return undefined;
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EACCES" || code === "EPERM")
      throw Error(code + ": Cannot verify the shared drawing header. Restore read access before saving drawing " +
        drawingVersion + " or supply a complete frame compatible with drawing " + previousDrawingVersion);
    throw error;
  }
}

export function isDrawingFile(file: string) {
  try { return drawingHeader(readFileSync(file, "utf8")); }
  catch (e) {
    // Keep the building reader's diagnostic for an inaccessible entry.
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw e;
  }
}

// Resolve all existing ancestors before making any new directory.
function canonical(path: string): string {
  try { return realpathSync.native(path); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT" || path === dirname(path)) throw e;
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error("Unresolved layer symlink");
    return join(canonical(dirname(path)), basename(path));
  }
}

function inside(root: string, path: string) {
  const rel = relative(root, path);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
    throw Error("Cannot write outside the entry's directory");
}

export function writeLayer(file: string, layer: string, content: string, allowErrors: unknown) {
  if (allowErrors !== undefined && typeof allowErrors !== "boolean") throw Error("allowErrors must be boolean");
  const entry = resolve(file);
  const root = realpathSync.native(dirname(entry));
  const spelled = resolve(root, layer);
  const target = canonical(spelled);
  if (!spelled.endsWith(".muro") || !target.endsWith(".muro")) throw Error("Only .muro files can be written");
  inside(root, canonical(dirname(spelled)));
  inside(root, target);
  const previous = lstatSync(target, { throwIfNoEntry: false });
  if (previous && !previous.isFile()) throw Error("Expected a regular .muro file");
  const overlay = (p: string) => canonical(p) === target ? content : undefined;
  const rejected = { written: false, target, ok: false };
  let report;
  try {
    const candidateIsSet = drawingHeader(content);
    const editingEntry = canonical(entry) === target;
    const drawing = editingEntry && !previous ? candidateIsSet : isDrawingFile(entry);
    if (editingEntry && drawing !== candidateIsSet) throw Error("Keep building and drawing entries separate");
    if (drawing || candidateIsSet) {
      // A building entry can also anchor a complete adjacent drawing entry.
      // A shared frame must be edited through its owning drawing set.
      if (!drawing && previous && !isDrawingFile(target)) throw Error("Keep building and drawing entries separate");
      const set = loadDrawingSet(drawing ? entry : target, overlay);
      if (!drawing && canonical(set.source) !== canonical(entry)) throw Error("Drawing source differs from the building entry");
      if (![...set.files, ...set.model.layers].some(p => canonical(p) === target))
        throw Error("Layer is outside this drawing set");
      // Other sets can import this file from outside the entry directory.
      // Their versions cannot be inferred from a successful preflight here.
      if (!editingEntry && drawing && previous && set.files.includes(target) &&
          drawingEdition(content) === drawingVersion &&
          storedEdition(target) === previousDrawingVersion)
        throw Error("Keep the earlier header on a shared drawing file or import a separate copy");
      const review = checkDrawings(set);
      if (!review.ok) return { ...review, ...rejected };
      report = { ...review, spaces: set.model.spaces.size };
    } else {
      const model = parseFileWith(entry, overlay);
      if (!model.layers.some(p => canonical(p) === target)) throw Error("Layer is outside this building composition");
      const result = check(model);
      const ok = !result.errors.length;
      const staged = allowErrors ?? !usesMuro2(model);
      if (!ok && !staged) return { ...result, ...rejected };
      report = { ok, spaces: model.spaces.size, ...result };
    }
  } catch (e) {
    return { ...rejected, parseError: e instanceof Error ? e.message : String(e) };
  }
  mkdirSync(dirname(target), { recursive: true });
  inside(root, realpathSync.native(dirname(target)));
  const tmp = `${target}.tmp-${randomUUID()}`;
  try {
    writeFileSync(tmp, content, { flag: "wx", mode: previous?.mode ?? 0o600 });
    renameSync(tmp, target);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") {
      try { unlinkSync(tmp); } catch { /* The failed write may not have created the file. */ }
    }
    throw e;
  }
  return { written: target, ...report };
}
