import { existsSync, readFileSync } from "node:fs";

import ts from "typescript";

const directory = "test/acceptance/";
export type Criterion = {
  id:string; result:string; reference:string; suites:string[]; owner:string; match:string;
};
const groups = [
  ["core","K",78], ["geometry","G",64], ["details","D",66], ["drawings","S",46]
] as const;

export function criteria(): Criterion[] {
  const rows:Criterion[] = [];
  for (const [name,prefix,count] of groups) {
    const seen = new Set<string>();
    const text = readFileSync(directory+name+".md","utf8");
    for (const row of text.split("\n").filter(r=>/^\|\s*`?[A-Z]\d/.test(r))) {
      const fields = row.split("|").slice(1,-1).map(s=>s.trim());
      const [id,result,reference,files,match="-"] = fields as [string,string,string,string,string?];
      if(![4,5].includes(fields.length) || !result || !reference || !files || !match ||
        seen.has(id) || !id.startsWith(prefix) || !existsSync("docs/"+reference))
        throw Error("Invalid acceptance row in "+name+" "+row);
      const suites = files.split(",").map(s=>s.trim());
      const owner = suites[0]!;
      for(const suite of suites) if(!/^[a-z0-9-]+$/.test(suite) || !existsSync(suitePath(suite)))
        throw Error(id+" invalid suite "+suite);
      rows.push({id,result,reference,suites,owner,match});
      seen.add(id);
    }
    const expected = Array.from({length:count},(_,i)=>prefix+String(i+1).padStart(2,"0"));
    if(expected.some(id=>!seen.has(id)) || seen.size!==count)
      throw Error(name+" missing or unexpected IDs "+expected.filter(id=>!seen.has(id)).join(", "));
  }
  return rows;
}
export function suitePath(name:string) {
  return "test/"+name+".test.ts";
}

// Flatten each owner independently. A key may occur on unrelated hosts.
// Field constraints stay attached, including empty permissions and enum lists.
export function inventory(schema:Record<string,unknown>) {
  const out = new Map<string,unknown>();
  function key(path:string,value:unknown) {
    if (out.has(path)) throw Error("Duplicate "+path);
    out.set(path,value);
  }
  function visit(owner:string,v:unknown) {
    if(Array.isArray(v)) {
      for(const word of v.length?v:["-"]) key(owner+" "+word,word);
    } else if(v && typeof v==="object") {
      for(const [field,child] of Object.entries(v)) {
        const path = owner ? owner+"."+field.replaceAll(" ","_") : field;
        if (/^(attributes|rows|placements|joints)\.[^.]/.test(owner) || typeof child!=="object")
          key(owner+" "+field,child);
        else visit(path,child);
      }
    } else throw Error("Malformed schema member "+owner);
  }
  visit("",schema);
  return out;
}

export function bindings(rows:Criterion[],schema:Record<string,unknown>) {
  const available = inventory(schema);
  const keys = new Map<string,string>();
  for(const row of readFileSync(directory+"fields.txt","utf8").split("\n")) {
    if(!row || row.startsWith("#")) continue;
    const [id,owner,...words] = row.split(/\s+/);
    if(!id || !rows.some(r=>r.id===id) || !words.length) throw Error("Invalid binding "+row);
    for(const word of words) {
      const path = owner+" "+word;
      if(!available.has(path) || keys.has(path)) throw Error("Unexpected or repeated "+path);
      keys.set(path,id);
    }
  }
  const missing = [...available.keys()].filter(k=>!keys.has(k));
  if(missing.length) throw Error("Unassigned fields "+missing.join(", "));
  return [...keys].map(([path,id])=>({path,id,domain:available.get(path)}));
}

export type Observation = {suite:string; title:string; passed:boolean};
// One ID can require several independent tests. Losing just one registration
// must not allow an unrelated test using the same ID to stand in for it.
export function declarations(rows:Criterion[]) {
  const found:Observation[] = [];
  for(const suite of new Set(rows.filter(r=>r.match==="-").map(r=>r.owner))) {
    const file = suitePath(suite);
    const source = ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest);
    for(const statement of source.statements) {
      if(!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
      const call = statement.expression;
      const callee = call.expression.getText(source);
      if(!/^test(\.|$)/.test(callee)) continue;
      const title = call.arguments[0];
      if(callee!=="test" || !title || !ts.isStringLiteralLike(title) ||
        found.some(t=>t.suite===suite && t.title===title.text))
        throw Error("Expected a distinct literal test name in "+file);
      found.push({suite,title:title.text,passed:true});
    }
  }
  return found;
}

export function evaluate(rows:Criterion[],observed:Observation[],expected:Observation[]=[]) {
  for(const o of observed) {
    if((!o.suite.endsWith("-contract") || o.suite==="assessment-contract") &&
        !rows.some(r => r.owner===o.suite && r.match==="-")) continue;
    const ids = o.title.match(/\b[DGSK]\d+\b/g);
    if(!ids || ids.some(id=>!rows.some(r=>r.id===id && r.owner===o.suite)))
      throw Error("Unassigned contract test "+o.suite+" "+o.title);
  }
  return rows.map(r=>{
    const tests = observed.filter(o=>o.suite===r.owner && (r.match==="-" ?
      o.title.split(/\s+/).includes(r.id) : o.title.includes(r.match)));
    const missing = expected.some(e=>e.suite===r.owner && e.title.split(/\s+/).includes(r.id) &&
      !tests.some(t=>t.title===e.title));
    const status = !tests.length || missing ? "MISSING" : new Set(tests.map(t=>t.title)).size!==tests.length || (r.match!=="-" && tests.length!==1) ?
      "AMBIGUOUS" : tests.every(t=>t.passed) ? "PASS" : "FAIL";
    return {...r,status,tests:tests.map(t=>t.title)};
  });
}

// Keep supporting examples separate. Executing a helper while checking
// a caller does not give the helper an independent acceptance verdict.
export function examples(observed:Observation[]) {
  const examples = readFileSync(directory+"observations.tsv","utf8").trimEnd().split("\n");
  if(examples.shift()!=="id\tsuite\ttitle\treference\texpected" || !examples.length)
    throw Error("Missing acceptance examples");
  const titles = new Set<string>();
  return examples.map((text,i)=>{
    const [id,suite,title,reference,expected,extra] = text.split("\t");
    const key = suite+"\t"+title;
    if (id!=="R"+String(i+1).padStart(3,"0") || !suite || !title || !reference || !expected ||
        extra!==undefined || titles.has(key) || !existsSync("docs/"+reference))
      throw Error("Invalid example "+text);
    titles.add(key);
    const hit = observed.filter(o=>o.suite===suite && o.title===title);
    if (hit.length!==1 || !hit[0]!.passed) throw Error("Unconfirmed example "+id+" "+key);
    return {id,suite,title,reference,expected};
  });
}

// A missing test must be detectable even when its entire declaration is deleted.
export function requiredOutcomes() {
  const lines = readFileSync(directory+"outcomes.tsv","utf8").trimEnd().split("\n");
  if (lines.shift()!=="suite\ttitle" || !lines.length) throw Error("Missing measured cases");
  return lines.map(line=>{
    const [suite,title,extra] = line.split("\t");
    if(!suite?.endsWith("-outcomes") || !title || extra!==undefined)
      throw Error("Invalid outcome "+line);
    return {suite,title};
  });
}

export function outcomes(rows:Criterion[], observed:Observation[]) {
  const pending = new Set(observed.filter(o=>o.suite.endsWith("-outcomes")));
  const selected = requiredOutcomes().map(({suite,title})=>{
    const hits=observed.filter(o=>o.suite===suite && o.title===title);
    const ids=title.match(/\b[DGSK]\d{2}\b/g);
    if(!ids || ids.some(id=>!rows.some(r=>r.id===id)) ||
        hits.length!==1 || !hits[0]!.passed || !pending.delete(hits[0]!))
      throw Error("Unconfirmed outcome "+suite+" "+title);
    return {suite,title,ids};
  });
  if(pending.size) throw Error("Unassigned outcome "+[...pending].map(t=>t.title).join(", "));
  return selected;
}
