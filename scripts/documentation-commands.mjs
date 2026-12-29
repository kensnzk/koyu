import { readFileSync } from "node:fs";
import { example } from "./documents.mjs";

// Only direct invocations with a reviewed output and a known local input qualify.
// All other shell blocks are recorded with a reason in the audit.
function pair(page, block) {
  const next = page.blocks[block.index];
  if (block.tag !== "sh" || next?.heading !== block.heading || !["text","json","json-part"].includes(next.tag)) return;
  if (/^docs\/start\/(?:index|install)\.md$/.test(page.file) && block.body.includes("\n")) {
    const parts = block.body.split("\n").map(body=>pair(page,{...block,body}));
    if (parts.every(Boolean)) return {...parts[0], more:parts.slice(1).map(p=>p.args)};
    return;
  }
  const cmd = /^(?:npx tsx src\/cli\.ts|koyu|node dist\/cli\.js) +([a-zA-Z0-9_.+ /-]+)$/.exec(block.body);
  if (!cmd || cmd[1].replace(/L\d+\.\.L\d+/g,"").includes("..")) return;
  const args = cmd[1].split(/ +/);
  if (args.some((a,i)=>a.startsWith("/") && !(args[0]==="doors" && i>=2))) return;
  const output = args[args.indexOf("-o")+1];
  if (args.includes("-o") && !/^(?:out\/)?[\w.-]+\.svg$/.test(output)) return;
  const input = args[1] ?? "";
  if (input.startsWith("examples/") || ["--version","--help"].includes(args[0])) return {args,next};
  if (!input.endsWith(".muro")) return;
  const files = fixtures(page,block);
  if (Object.hasOwn(files,input)) return {args,next,files};
}

function fixtures(page,block) {
  const cli = "reference/cli/", diagnostics = "reference/diagnostics/";
  const name = page.file.slice(5,-3);
  if (name==="why/dsl-not-yaml") {
    const src=example(name);
    return {"tr-a.muro":src,"tr-b.muro":src.replace("3600 7200","4200 7200")};
  }
  if (name==="start/index") {
    const earlier = page.blocks.slice(0,block.index-1).filter(b=>b.tag.startsWith("muro"));
    return {"out/house.muro":earlier.at(-1).body};
  }
  if (name==="howto/write-as-built") {
    const layer = i=>example(name,"muro-part",i);
    return {"main.muro":layer(0),"plan.muro":layer(1),"as-built.muro":layer(2),"plan-only.muro":layer(7)};
  }
  if (name==="why/composition-is-for-time" || name===cli+"layers") {
    const layer = i=>example("why/composition-is-for-time","muro-part",i);
    return {"main.muro":layer(0),"plan.muro":layer(1),"as-built.muro":name===cli+"layers" ? example(name,"muro-part",1) : layer(2)};
  }
  const sealed = example(cli+"ci"), two = readFileSync("examples/two-rooms.muro","utf8");
  const bad = example(diagnostics+"reading","muro-bad");
  const daylight = example("howto/windows-and-daylight");
  const tight = example("reference/validate/runs","muro-caution");
  const files = {
    "old.muro":sealed.replace(/^muro .*/,"muro 1.9"), "noh.muro":example(diagnostics+"suf","muro-bad"),
    "bad.muro":bad, "b1.muro":bad, "broken.muro":"grid X 0 3600\nspace /L1/a room X1..X2 Y1..Y2",
    "warn.muro":sealed.replace(" slab:150",""), "caution.muro":example(cli+"validate","muro-caution"),
    "sealed.muro":name==="why/green-is-not-a-building" || name===cli+"check" ? example(name) : sealed,
    "before.muro":two, "after.muro":two.replace("w:780","w:900").replace(/(\/L1\/b room .*?name:)\S+/,"$1"+(page.source.match(/to `name:([^`]+)`/)?.[1] ?? "Study")),
    "derived.muro":example(cli+"json"),"two.muro":example("howto/add-a-storey"),
    "daylight.muro":daylight,"daylight-none.muro":daylight.replace(/^  window .*\n?/gm,""),
    "nolevels.muro":"muro 2.1.0","nolevel.muro":"muro 2.1.0",
    "first.muro":example("start/install"),"corner.muro":example("reference/form/regions"),
    "ramp.muro":example(diagnostics+"run"),"tight.muro":tight,
  };
  if (name===cli+"validate") files["main.muro"]=two;
  if (name==="reference/validate/runs") files["main.muro"]=tight;
  if (name==="reference/validate/site") files["main.muro"]=example(name,"muro-caution");
  if (name===diagnostics+"reading") files["broken.muro"]=example(name,"muro-bad",2);
  if (name===diagnostics+"syn") files["bad.muro"]=example(name,"muro-bad");
  if (name===diagnostics+"sit") files["bad.muro"]=example(name,"muro",4);
  if (name===diagnostics+"day") files["house.muro"]=example(name,"muro",1);
  return files;
}

// Freeze the command and channel before spawning anything. Changes in the
// checked examples require an explicit review of the corresponding TSV rows.
export function commands(documents) {
  const rows = readFileSync("test/fixtures/documentation-cli.tsv","utf8").trimEnd().split(/\r?\n/).slice(1);
  const pairs = new Map();
  const problems = [];
  let at = 0;
  for (const page of documents) for (const block of page.blocks) {
    const match = pair(page,block);
    if (!match) continue;
    const calls = [match.args,...match.more??[]].map(args=>{
      const [file,status,stream,argv] = (rows[at++]??"").split("\t");
      if (page.file!==file || argv!==args.join(" ") || !/^[012]$/.test(status) || !["stdout","stderr"].includes(stream)) {
        problems.push(page.file+":"+block.line+" review documentation-cli.tsv row "+(at+1)+" for "+args.join(" "));
        return;
      }
      return {args,status:Number(status),stream};
    });
    if (calls.every(Boolean)) pairs.set(block,{next:match.next,calls,files:match.files});
  }
  if (at < rows.length) problems.push("Unpaired commands in documentation-cli.tsv");
  return { pairs, problems };
}
