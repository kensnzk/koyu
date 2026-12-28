import ts from "typescript";

type Change = { domain: string; name: string; value: string; owner?: string; removed?: boolean };

// Compare complete declarations, including deletions. Line-based searches miss a
// change inside a multiline schema and confuse two owners of the same key.
function declarations(file: string, source: string) {
  const tree = ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const printer = ts.createPrinter({removeComments:true});
  const declarations = new Map<string,Change>();
  const keep = (domain:string,name:string,node:ts.Node,owner?:string) => {
    const value = printer.printNode(ts.EmitHint.Unspecified,node,tree);
    declarations.set([domain,owner,name].join("/"),{domain,name,value,owner});
  };
  function fields(node:ts.Expression, domain:string, owner?:string) {
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return fields(node.expression,domain,owner);
    if (!ts.isObjectLiteralExpression(node)) return;
    for (const member of node.properties) {
      if (!ts.isPropertyAssignment(member)) continue;
      const key = member.name.getText(tree).replace(/["']/g,"");
      if (domain==="ATTR_LEDGER" && !owner) fields(member.initializer,domain,key);
      else keep(domain,key,member,owner);
    }
  }
  function visit(node:ts.Node) {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const id=node.name.getText(tree);
      if (["TOOLS","ATTR_LEDGER","DIAGNOSTIC_CODES"].includes(id)) fields(node.initializer,id);
      if (id==="MURO_SUPPORT" || id==="KOYU_VERSION") keep("version",id,node);
    }
    if (file==="src/index.ts" && ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause))
      for (const item of node.exportClause.elements) keep("export",item.name.text,item,node.moduleSpecifier?.getText(tree));
    if (file==="src/cli.ts") {
      if (ts.isCaseClause(node) && ts.isStringLiteral(node.expression) && node.parent.parent.expression.getText(tree)==="cmd")
        keep("command",node.expression.text,node);
      if (ts.isIfStatement(node)) {
        const condition = node.expression.getText(tree);
        const key = /^cmd === "(sheet|diff|migrate)"$/.exec(condition)?.[1];
        if (key) keep("command",key,node);
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
  return declarations;
}

export function changedContracts(file:string, previous:string, current:string) {
  if (!/^src\/(?:core\/(?:model|vocabulary|diagnose)|index|mcp|cli)\.ts$/.test(file)) return [];
  const a=declarations(file,previous), b=declarations(file,current);
  return [...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)?.value!==b.get(k)?.value)
    .map(k=>b.get(k)??{...a.get(k)!,removed:true});
}

const attrSections:Record<string,string>={
  opening:"door / window / opening asset",component:"component asset",area:"area / seg / column",
  seg:"area / seg / column",column:"area / seg / column",level:"level holds no attribute dictionary",
  origin:"origin holds no attribute dictionary either",
};
function section(source:string,heading:string,depth=2) {
  const marker="#".repeat(depth);
  const lines=source.split(/\r?\n/);
  const start=lines.findIndex(l=>l===marker+" "+heading || l.startsWith(marker+" "+heading+" "));
  if (start<0) return "";
  const next=lines.findIndex((l,i)=>i>start && new RegExp("^#{1,"+depth+"} ").test(l));
  return lines.slice(start,next<0?undefined:next).join("\n");
}

export function ownsChange({domain,name,owner,removed}:Change,page:string,old:string,now:string) {
  const changed = (project:(s:string)=>string) => {
    const normalized=(s:string)=>project(s).replace(/\s+/g,"");
    return !!normalized(now) && normalized(old)!==normalized(now);
  };
  const token = "`"+name+"`";
  const rows = (source:string)=>source.split("\n").filter(l=>l.startsWith("|") && l.includes(token)).join("\n");
  // Removing a declaration can remove the last mention from its table.
  // Require the exact row to disappear while the table's section survives.
  const removedRow = (heading:string,depth=2,select=rows) =>
    !!removed && !!section(now,heading,depth) && !!select(section(old,heading,depth)) && !select(section(now,heading,depth));
  if (removed && (domain==="command" || domain==="TOOLS")) {
    const cli=domain==="command";
    return page===(cli?"cli":"mcp")+"/index.md" && removedRow(cli?"Subcommands":"Tools",2,
      s=>s.split("\n").find(l=>l.startsWith("| ["+token+"]"))??"");
  }
  switch (domain) {
    case "TOOLS": return /^mcp\/tools-/.test(page) && changed(s=>section(s,name));
    case "command": return page==="cli/"+name+".md";
    case "export": return page==="api/index.md" && (changed(s=>rows(section(s,"The surface is written down"))) ||
      removedRow("The surface is written down"));
    case "version":
      return name==="MURO_SUPPORT" && page==="muro/version.md";
    case "DIAGNOSTIC_CODES":
      return (page==="diagnostics/"+name.slice(0,3).toLowerCase()+".md" &&
        (changed(s=>section(s,name)) || (name==="SYN01" && changed(s=>s.split("\n").find(l=>l.startsWith("| SYN01 |")) ?? "")))) ||
        (page==="diagnostics/retired.md" && changed(s=>s.split("\n").filter(l=>l.includes(name)).join("\n")));
    case "ATTR_LEDGER": {
      const heading=attrSections[owner!]??(["space","boundary","zone"].includes(owner!)?owner!:"Grid and structural member fields");
      return page==="muro/attributes.md" && (changed(s=>rows(section(s,heading,3))) || removedRow(heading,3));
    }
    default: return false;
  }
}
