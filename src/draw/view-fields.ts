export const drawingVersion = "1.1.0";
export const previousDrawingVersion = "1.0.0";
export const drawingAdditions: Record<string, readonly string[]> = {
  ceiling: ["details", "crop"], roof: ["details", "crop"], "stair.plan": ["details"],
};
export const legacyDrawingVersion = "1";
export const languages = ["ja", "en"] as const;
// A crop selects part of an existing projection. Keep the authored name for
// listDrawings, source comparisons and SVG provenance.
export const cropAliases = { local: "plan", "wall-section": "section" } as const;
export const cropRules = { require: "crop", exclude: "dims" } as const;
export const backgroundPage = "page";
export function projectionKind(name: string): string {
  return Object.hasOwn(cropAliases, name) ? cropAliases[name as keyof typeof cropAliases] : name;
}

const cuts = ["cut-width", "hatch", "grid-line", "dims"];
export const sharedOptions = ["box", "caption", "align"];
export const viewOptions: Record<string, readonly string[]> = {
  plan: [...cuts, "details", "tags", "refs", "crop"],
  section: [...cuts, "details", "look", "crop", "refs", "levels"],
  elevation: ["frame", "details", "crop", "levels", "grid-line", "dims"],
  index: ["rows"], finishes: ["rows"], parts: ["rows"],
  ceiling: drawingAdditions.ceiling!, roof: drawingAdditions.roof!, areas: [], site: [], interior: ["face", "details"],
  stair: ["view", "flight", "step", "side", "details", "crop"],
  detail: ["for", "view"],
  schedule: ["details", "columns", "rows", "fields", "widths", "refs"],
};

export const titles = ["project", "office", "client", "author", "checked", "date", "status"];
export const revisionKeys = ["revision", "issued", "change"];
export const frameFields = ["number", "title", "scale", "page", ...titles, ...revisionKeys];
export const scheduleFields = ["code","front","type","name","kind","qty","width","height","sill","head","style","panels",
  "hinge","swing","spec","fire","detail","wall","levels","rooms","placements"];

export const choices = {
  "detailView": ["plan","section","elevation"] as const,
  "stairView": ["plan","longitudinal","cross"],
  "stairSide": ["left","right"],
  "schedule": ["all","typed","untyped","door","window"],
  "tags": ["typed","all","none"],
  "face": ["N","S","E","W"],
  "grid-line": ["centre","solid","dash"],
  "hatch": ["none","solid","diagonal"],
  "align": ["left","centre","right"],
  "dims": ["none","overall","chain","both"],
  "levels": ["none","storeys","all"],
};
