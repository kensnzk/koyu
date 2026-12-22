import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bindings, criteria, declarations, evaluate, examples, outcomes, requiredOutcomes, type Observation } from "../scripts/acceptance.js";
import { dictionary } from "../scripts/schema.js";

test("K28 the independent key list assigns every owner and rejects an unassigned spelling or removal", () => {
  const rows = criteria();
  const schema = JSON.parse(readFileSync("src/schema.json","utf8"));
  assert.deepEqual(bindings(rows,schema),bindings(rows,dictionary()));
  schema.rows.flight.extra = "positive";
  assert.throws(()=>bindings(rows,schema),/Unassigned fields rows.flight extra/);
  delete schema.rows.flight.extra;
  schema.canonical.records.openings = schema.canonical.records.openings.filter((k:string)=>k!=="swing");
  assert.throws(()=>bindings(rows,schema),/canonical.records.openings swing/);
});

test("K29 only a named test from the assigned suite supplies evidence", () => {
  const rows = criteria();
  const declared = declarations(rows);
  const named = rows.filter(r=>r.match==="-");
  assert.deepEqual(evaluate(named,declared).filter(r=>r.status!=="PASS"),[]);
  const repeated = evaluate(named,[...declared,declared[0]!],declared);
  assert.ok(repeated.some(r=>r.status==="AMBIGUOUS"));
  const oneLess = evaluate(named,declared.slice(1),declared);
  assert.ok(oneLess.some(r=>r.status==="MISSING"));
  const row = rows.find(r=>r.id==="K11")!;
  const title = row.match;
  const sample = {title,suite:row.owner,passed:true};
  const status = (...events:Observation[])=>evaluate([row],events)[0]!.status;
  assert.equal(status(sample),"PASS");
  assert.equal(status(),"MISSING");
  assert.equal(status({...sample,title:"unrelated"}),"MISSING");
  assert.equal(status({...sample,suite:"cli"}),"MISSING");
  assert.equal(status({...sample,passed:false}),"FAIL");
  assert.equal(status(sample,sample),"AMBIGUOUS");
  assert.throws(()=>status({...sample,suite:"core-contract",title:"K99 unknown"}),/Unassigned/);
});

test("K29 Supporting examples require a single passing result for the complete title in its suite", () => {
  const samples = readFileSync("test/acceptance/observations.tsv","utf8")
    .trimEnd().split("\n").slice(1).map(line=>{
      const [,suite,title] = line.split("\t");
      return {suite:suite!,title:title!,passed:true};
    });
  assert.equal(examples(samples).length,samples.length);
  const [first,...rest]=samples;
  assert.throws(()=>examples(rest),/Unconfirmed example/);
  assert.throws(()=>examples([first!,...samples]),/Unconfirmed example/);
  assert.throws(()=>examples([{...first!,passed:false},...rest]),/Unconfirmed example/);
  assert.throws(()=>examples([{...first!,suite:"other"},...rest]),/Unconfirmed example/);
  assert.throws(()=>examples([{...first!,title:first!.title+" amended"},...rest]),/Unconfirmed example/);
});

test("K29 Every measured outcome needs its own named test and one passing event",()=>{
  const rows=criteria();
  const suites = new Set(requiredOutcomes().map(c=>c.suite));
  const items=declarations([...suites].map(owner=>({...rows[0]!,match:"-",owner})));
  assert.equal(outcomes(rows,items).length,items.length);
  const [first,...rest]=items;
  assert.throws(()=>outcomes(rows,rest),/Unconfirmed outcome/);
  assert.throws(()=>outcomes(rows,[...items,first!]),/Unconfirmed outcome/);
  assert.throws(()=>outcomes(rows,[...rest,{...first!,passed:false}]),/Unconfirmed outcome/);
  assert.throws(()=>outcomes(rows,[...items,{...first!,title:"unassigned"}]),/Unassigned outcome/);
});
