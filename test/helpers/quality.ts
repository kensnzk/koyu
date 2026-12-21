import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = new URL("../acceptance/README.md",import.meta.url);
const testDir = fileURLToPath(new URL("../",import.meta.url));

export function qualityRows(text = readFileSync(source,"utf8")) {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf("| ID | Acceptance criterion | Test files |");
  if (start === -1 || lines[start+1] !== "| --- | --- | --- |") throw Error("Missing quality table");
  const rows = [];
  const ids = new Set<string>();
  for (const line of lines.slice(start+2)) {
    if (!line.trim()) break;
    const match = /^\| ([A-Z]\d+) \| ([^|]+) \| (`[a-z0-9-]+`(?: +`[a-z0-9-]+`)*) \|$/.exec(line);
    if (!match || !match[2]!.trim()) throw Error("Invalid quality row " + line);
    const id = match[1]!;
    if (ids.has(id)) throw Error("Duplicate quality ID " + id);
    ids.add(id);
    const files = match[3]!.split(/ +/).map(name => name.slice(1,-1)+".test.ts");
    rows.push({id,criterion:match[2]!.trim(),files});
  }
  if (!rows.length) throw Error("Empty quality table");
  return rows;
}

type Event = { type:string; data:{
  file?:string; name?:string; line?:number; column?:number; details?:{type:string};
  skip?:boolean|string; todo?:boolean|string;
} };

export default async function* quality(events: AsyncIterable<Event>) {
  const counts = new Map<string,{pass:number; total:number; incomplete:boolean}>();
  for await (const {type,data} of events) {
    if (type !== "test:pass" && type !== "test:fail") continue;
    const file = data.file ? relative(testDir,data.file) : "(unknown file)";
    const counter = counts.get(file) ?? {pass:0,total:0,incomplete:false};
    counts.set(file,counter);
    // Node can report a successful process with zero tests as a test named after the file.
    const wrapper = data.line === 1 && data.column === 1 && data.name && data.file &&
      resolve(data.name) === resolve(data.file);
    const passed = type === "test:pass" && !wrapper &&
      (data.skip ?? false) === false && (data.todo ?? false) === false;
    if (!passed) {
      counter.incomplete = true;
      yield `Incomplete test in ${file} — ${data.name}\n`;
    }
    if (wrapper || data.details?.type === "suite") continue;
    counter.total++;
    if (passed) counter.pass++;
  }
  const rows = qualityRows();
  let complete = rows.length > 0;
  for (const row of rows) {
    let pass = 0, total = 0, incomplete = false;
    const missing: string[] = [];
    for (const file of row.files) {
      const c = counts.get(file);
      if (!c?.total) missing.push(file);
      else { pass += c.pass; total += c.total; incomplete ||= c.incomplete; }
      counts.delete(file);
    }
    const ok = !incomplete && !missing.length && pass === total;
    if (!ok) complete = false;
    yield `${row.id} ${ok ? "PASS" : "INCOMPLETE"} ${pass}/${total} ${row.criterion}\n`;
    if (missing.length) yield `Missing tests in ${missing.join(", ")}\n`;
  }
  if (counts.size) yield `Unassigned results in ${[...counts.keys()].join(", ")}\n`;
  if (!complete || counts.size) process.exitCode = 1;
}
