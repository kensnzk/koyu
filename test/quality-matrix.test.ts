import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { qualityRows } from "./helpers/quality.js";

test("each test file belongs to one primary criterion in the quality matrix", () => {
  const rows = qualityRows();
  const suites = readdirSync(new URL(".",import.meta.url)).filter(f => f.endsWith(".test.ts"));
  assert.deepEqual(rows.flatMap(r => r.files).sort(),suites.sort());
});

const header = "| ID | Acceptance criterion | Test files |\n| --- | --- | --- |\n";
const good = "| T01 | Check both results. | `both` |\n";

test("a malformed row or file assignment cannot disappear from the matrix", () => {
  assert.throws(()=>qualityRows(header),/Empty/);
  assert.throws(()=>qualityRows(header+good+good),/Duplicate/);
  for (const bad of ["| T02 |  | `other` |","| T02 | Check. | `both` other |","| T02 | Check. | `other`"]) {
    assert.throws(()=>qualityRows(header+good+bad),/Invalid/);
  }
});

test("the quality reporter counts real tests and rejects empty, pending or unassigned results", t => {
  const cwd = mkdtempSync(join(tmpdir(),"koyu-quality-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  mkdirSync(join(cwd,"test/helpers"),{recursive:true});
  mkdirSync(join(cwd,"test/acceptance"),{recursive:true});
  copyFileSync(new URL("./helpers/quality.ts",import.meta.url),join(cwd,"test/helpers/quality.ts"));
  writeFileSync(join(cwd,"package.json"),'{"type":"module"}');
  const fixtures = {
    both: 'describe("pair",()=>{test("one",()=>{});test("two",()=>{})})',
    empty: "",
    suite: 'describe("empty",()=>{})',
    pending: 'test("skip",{skip:""},()=>{});test("todo",{todo:""},()=>{})',
  };
  for (const [file,body] of Object.entries(fixtures)) {
    writeFileSync(join(cwd,`test/${file}.test.ts`),'import {describe,test} from "node:test";\n'+body);
  }
  const env = {...process.env};
  delete env.NODE_TEST_CONTEXT;
  function report(rows:string, ...files:string[]) {
    writeFileSync(join(cwd,"test/acceptance/README.md"),header+rows);
    const result = spawnSync(process.execPath,[
      "--import",import.meta.resolve("tsx"),"--test","--test-reporter=./test/helpers/quality.ts",
      ...files.map(file=>`test/${file}.test.ts`),
    ],{cwd,env,encoding:"utf8"});
    assert.ifError(result.error);
    return {status:result.status,output:result.stdout+result.stderr};
  }
  const complete=report(good,"both");
  assert.equal(complete.status,0,complete.output);
  assert.match(complete.output,/T01 PASS 2\/2/);
  const missing=report(good.replace("`both`","`both` `empty`")+
    "| T02 | Check suite. | `suite` |\n| T03 | Check pending. | `pending` |",...Object.keys(fixtures));
  assert.equal(missing.status,1,missing.output);
  assert.match(missing.output,/T01 INCOMPLETE 2\/2/);
  assert.match(missing.output,/T02 INCOMPLETE 0\/0/);
  assert.match(missing.output,/T03 INCOMPLETE 0\/2/);
  const unassigned=report(good.replace("`both`","`absent`"),"both");
  assert.equal(unassigned.status,1,unassigned.output);
  assert.match(unassigned.output,/Missing tests in absent.test.ts/);
  assert.match(unassigned.output,/Unassigned results in both.test.ts/);
});
