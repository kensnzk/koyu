import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadDrawingSet } from "../../src/drawing-file.js";

const base=readFileSync("conformance/cases/coordinated-parts/main.muro","utf8")
  .replace("window detail","window name:W1 detail");
const source=`drawing 1.0.0
source ./main.muro
frame A3 420,297
  viewport 10,10 400,250
drawing P A3 Plan
  plan L1 1/50 refs:S,D,T dims:both
drawing S A3 Section
  section X1+3000 1/50 refs:D levels:all
drawing E A3 Elevation
  elevation S 1/50
drawing D A3 Detail
  detail Bay 1/20 for:W1
drawing T A3 Schedule
  schedule all 1/30 refs:D columns:1
drawing N A3 "Section at X1+1000"
  section X1+1000 1/50
`;
function set(text:string){
  const dir=mkdtempSync(join(tmpdir(),"koyu-views-"));
  try {
    writeFileSync(join(dir,"main.muro"),text);
    writeFileSync(join(dir,"set.muro"),source);
    return loadDrawingSet(join(dir,"set.muro"));
  } finally {rmSync(dir,{recursive:true,force:true});}
}
export function windowRevisions(){
  const original=set(base);
  const revision=set(base.replaceAll("1200","1500").replaceAll("1218","1518").replaceAll("1400","1700")
    .replaceAll("2400","2700").replaceAll("2100","2400").replaceAll(",700",",800"));
  return {original,revision};
}
