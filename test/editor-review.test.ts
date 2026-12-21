import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {resolve,join} from "node:path";
import {createRequire} from "node:module";

// Drive the actual extension callbacks. Only VS Code and its child process
// are replaced. The test controls completion order for two pending checks.
function editor(){
  const available=new Set<string>();
  const files=new Map<string,string>();
  const config:Record<string,unknown>={cliPath:"/example/cli.js"};
  const calls:{command:string;args:string[];finish:(e:unknown,stdout:string,stderr:string)=>void}[]=[];
  const seen=new Map<string,{message:string;range:{line:number}}[]>();
  const root=resolve("test");
  type Document={uri:{scheme:string;fsPath:string};getText:()=>string;languageId:string};
  let save:(doc:Document)=>void;
  const vscode={
    workspace:{
      workspaceFolders:[{uri:{fsPath:root}}],textDocuments:[],
      getConfiguration:()=>({get:(name:string,fallback:unknown)=>config[name]??fallback}),
      onDidSaveTextDocument:(fn:typeof save)=>{save=fn;},onDidOpenTextDocument:()=>{},onDidCloseTextDocument:()=>{},
    },
    languages:{createDiagnosticCollection:()=>seen},commands:{registerCommand:()=>{}},
    window:{createOutputChannel:()=>({appendLine:()=>{}}),setStatusBarMessage:()=>{}},
    Uri:{file:(p:string)=>p}, Range:class {constructor(public line:number){}},
    Diagnostic:class {constructor(public range:unknown,public message:string){}},
    DiagnosticSeverity:{Warning:1,Error:0},
  };
  const cp={execFile:(command:string,args:string[],_:unknown,finish:typeof calls[number]["finish"])=>{
    calls.push({command,args,finish});
  }};
  const file=resolve("editors/vscode/extension.js");
  const load=createRequire(file);
  const mod={exports:{} as {activate(ctx:unknown):void;deactivate():void}};
  runInNewContext(readFileSync(file,"utf8"),{module:mod,process,require:(id:string)=>
    id==="vscode"?vscode:id==="node:child_process"?cp:id==="node:fs"?{existsSync:(p:string)=>available.has(p)||files.has(p),readFileSync:(p:string)=>files.get(p)}:load(id)},{filename:file});
  mod.exports.activate({subscriptions:[]});
  return {config,calls,seen,root,available,files,stop:mod.exports.deactivate,open:(body:string,path="set.muro")=>{
    save({uri:{scheme:"file",fsPath:join(root,path)},languageId:"koyu",getText:()=>body});
  }};
}
const source="# Example\ndrawing 1.0.0\nsource ./main.muro\ndrawing P A3 Plan";
test("the editor distinguishes drawing entries, invalid headers, configured frames and buildings",()=>{
  const {config,calls,root,open}=editor();
  open(source);
  open(source.replace("1.0.0","bad"));
  config.drawingEntry="set.muro";
  open("drawing 1.0.0\nframe A3 420,297","frames/shared.muro");
  config.cliPath="/example/koyu";
  open("muro 2.0.0","main.muro");
  for(const c of calls.slice(0,3)){
    assert.equal(c.command,process.execPath);
    assert.deepEqual([...c.args],["/example/cli.js","sheet",join(root,"set.muro"),"--check","--json"]);
  }
  assert.equal(calls.length,4);
  assert.deepEqual([...calls[3]!.args],["check",join(root,"main.muro"),"--json"]);
  config["check.enabled"]=false;
  open(source);
  assert.equal(calls.length,4);
});

test("workspace CLI selection prefers the installed binary and ignores unrelated build folders",()=>{
  const {available,root,config,open,calls}=editor();
  config.cliPath="";
  const built=join(root,"dist","cli.js"), installed=join(root,"node_modules",".bin","koyu");
  available.add(built);
  open(source);
  available.add(join(root,"src","core","parse.ts"));
  open(source);
  available.add(installed);
  open(source);
  assert.deepEqual(calls.map(c=>c.command),["koyu",process.execPath,installed]);
  assert.equal(calls[1]!.args[0],built);
});
test("a late response cannot erase the diagnostics of a newer drawing revision",()=>{
  const {open,calls,root,seen}=editor();
  open(source);
  open(source);
  const last=calls[1]!;
  last.finish(null,JSON.stringify({errors:["P: no such page"],warnings:[]}),"");
  calls[0]!.finish(null,JSON.stringify({errors:[],warnings:[]}),"");
  const p=seen.get(join(root,"set.muro"))?.[0];
  assert.equal(p?.message,"P: no such page");
  assert.equal(p.range.line,3);
});
test("closing the extension withdraws the right of a pending check to publish",()=>{
  const {open,calls,stop,seen}=editor();
  open(source);
  stop();
  calls[0]!.finish(null,JSON.stringify({errors:["P: missing drawing"],warnings:[]}),"");
  assert.equal(seen.size,0);
});
test("diagnostics for a shared frame identify the failing imported file and declaration",()=>{
  const {open,calls,root,seen}=editor();
  open(source);
  calls[0]!.finish(null,JSON.stringify({errors:["set.muro:2: shared.muro:7: Invalid frame"],warnings:[]}),"");
  const p=seen.get(join(root,"shared.muro"))?.[0];
  assert.equal(p?.message,"Invalid frame");
  assert.equal(p.range.line,6);
});

test("a frame is checked through its configured set and building messages point to the saved layer",()=>{
  const {config,open,calls,seen,files,root}=editor();
  const frame="drawing 1.0.0\nframe A3 420,297";
  open(frame,"frames/standard.muro");
  assert.equal(calls.length,0);
  config.drawingEntry="set.muro";
  files.set(join(root,"set.muro"),source);
  open(frame,"frames/standard.muro");
  calls[0]!.finish(null,JSON.stringify({errors:["P: overflow"],warnings:[]}),"");
  assert.equal(seen.get(join(root,"set.muro"))?.[0]?.range.line,3);
  open("muro 2.0.0","main.muro");
  calls[1]!.finish(null,JSON.stringify([{file:"rooms.muro",line:7,message:"Invalid room",severity:"error"}]),"");
  assert.equal(seen.get(join(root,"rooms.muro"))?.[0]?.range.line,6);
});
