// Public Form surface. derive() is the only public operation that assembles shape.

// The constructors of matter. `Form` holds centre lines, thicknesses and z; raising matter from
// those is part of the derivation, so **there is exactly one implementation and it is this one.**
// A consumer that cannot import them has to rewrite them, and then the parts are shared while the
// rules of assembly are not — which is the door to "two shapes from one Form".
export {
  band,
  bandLine,
  columnRect,
  runPrism,
  thicken,
  type FormPrism,
} from "./core/derive.js";

export {
  derive,
  DERIVATION_CONSTANTS,
  type DeriveOptions,
  type Form,
  type FormBoundary,
  type FormColumn,
  type FormComponent,
  type FormInput,
  type FormLevel,
  type FormOpening,
  type FormPanel,
  type FormPlan,
  type FormRun,
  type FormSeg,
  type FormSite,
  type FormSpace,
  type FormSwing,
  type PlanClass,
  type PlanEntity,
  type PlanRole,
  type PlanSubject,
} from "./core/derive.js";

// The section and the elevation. **They read a `Form` and assemble no matter** — the classifying
// of what a vertical plane cut and what stands behind it is derivation's, for the same reason the
// horizontal one is (docs/why/plan-is-not-a-section.md).
export {
  axisOf,
  defaultLook,
  elevationForm,
  sectionArea,
  sectionForm,
  type FormSection,
  type LineFormSection,
  type LineSectionSpec,
  type SectionAxis,
  type SectionClass,
  type SectionEntity,
  type SectionLine,
  type SectionPt,
  type SectionSpec,
  type SectionSubject,
} from "./core/section.js";

export { TOLERANCES } from "./core/tolerance.js";

export type { Slab, SlabKind } from "./core/fabric.js";

export type {
  RunDevice,
  RunForm,
  RunPart,
  RunSolid,
  Seg2,
  VerticalRun,
} from "./core/vertical.js";

export { formBodies, type FormBody, type FormSubject } from "./core/bodies.js";

export { areaSchedule } from "./core/area-schedule.js";

export type { FormRoof, RoofVertex } from "./core/roof.js";
export type { FormMember, FormFoundation } from "./core/members.js";
