import { derive, type DeriveOptions } from "../core/derive.js";
import type { Model } from "../core/model.js";
import { verticalViews } from "../core/section.js";
import { renderPlan, type PlanOptions } from "./plan.js";
import { renderSection, renderElevation, type SectionOptions, type LineSectionOptions, type ElevationOptions } from "./section.js";

/** Derive once for a set of sheets. Prepare again when the model or derivation options change. */
export function prepareDrawings(model: Model, opts: DeriveOptions = {}) {
  const form = derive(model, opts);
  const views = verticalViews(form);
  return {
    planSheet: (options: Omit<PlanOptions, keyof DeriveOptions> = {}) => renderPlan(model, form, options),
    sectionSheet: (options: Omit<SectionOptions, "roofSketches"> | Omit<LineSectionOptions, "roofSketches">) =>
      renderSection(model, views, options),
    elevationSheet: (options: Omit<ElevationOptions, "roofSketches">) => renderElevation(model, views, options),
  };
}
