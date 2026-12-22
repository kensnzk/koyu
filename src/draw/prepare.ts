import { type Form, deriveBase, type DeriveOptions } from "../core/derive.js";
import type { Model } from "../core/model.js";
import { verticalViews, type FormSection,type LineFormSection } from "../core/section.js";
import { renderPlan, type PlanOptions } from "./plan.js";
import { renderSection, renderElevation, type SectionOptions, type LineSectionOptions, type ElevationOptions } from "./section.js";

/** Derive once for a set of sheets. Prepare again when the model or derivation options change. */
export function prepareDrawings(model: Model, opts: DeriveOptions = {}) {
  return drawingsForForm(model, deriveBase(model, opts));
}

export type InspectProjection=(s:FormSection|LineFormSection,elevation:boolean)=>void;
export function drawingsForForm(model: Model, form: Form, inspect?:InspectProjection) {
  const raw = verticalViews(form);
  const views:typeof raw=inspect ? {...raw,
    section:(...args)=>{const s=raw.section(...args);inspect(s,false);return s;},
    elevation:(...args)=>{const s=raw.elevation(...args);inspect(s,true);return s;},
  } : raw;
  return {
    planSheet: (options: Omit<PlanOptions, keyof DeriveOptions> = {}) => renderPlan(model, form, options),
    sectionSheet: (options: Omit<SectionOptions, "roofSketches"> | Omit<LineSectionOptions, "roofSketches">) =>
      renderSection(model, views, options),
    elevationSheet: (options: Omit<ElevationOptions, "roofSketches">) => renderElevation(model, views, options),
  };
}
