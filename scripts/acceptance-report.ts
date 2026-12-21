import { basename } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { bindings, criteria, declarations, evaluate, examples, outcomes, type Observation } from "./acceptance.ts";

type Event = {type:string;data:{file?:string;name?:string;skip?:unknown;todo?:unknown;details?:{type?:string}}};

export default async function* report(events:AsyncIterable<Event>) {
  const observations:Observation[] = [];
  const rows = criteria();
  const fields = bindings(rows,JSON.parse(readFileSync("src/schema.json","utf8")));
  for await(const {type,data} of events) {
    if(type!=="test:pass" && type!=="test:fail" || data.details?.type==="suite") continue;
    const suite = basename(data.file??"").replace(/(?:\.test)?\.ts$/,"");
    const passed = type==="test:pass" && (data.skip??false)===false && (data.todo??false)===false;
    observations.push({suite,title:data.name??"",passed});
    if(!passed) process.exitCode=1;
  }
  const measured = outcomes(rows,observations);
  for(const {suite,ids} of measured) for(const row of rows)
    if(ids.includes(row.id) && !row.suites.includes(suite)) row.suites.push(suite);
  yield "Passed measured outcomes "+measured.length+"\n";
  const results = evaluate(rows,observations,declarations(rows));
  for (const row of results) {
    for (const suite of row.suites) {
      const related = observations.filter(o=>o.suite===suite);
      if (!related.length) row.status="MISSING";
      else if (suite!==row.owner && related.some(o=>!o.passed)) row.status="FAIL";
    }
  }
  for(const r of results) {
    if(r.status!=="PASS") process.exitCode=1;
    yield r.id+" "+r.status+" "+r.result+"\n";
  }
  const supporting = examples(observations);
  yield "Passed supporting examples "+supporting.length+"\n";
  if(process.env.KOYU_EVIDENCE) writeFileSync(process.env.KOYU_EVIDENCE,
    JSON.stringify({results,fields,observations,supporting,measured},null,2)+"\n");
}
