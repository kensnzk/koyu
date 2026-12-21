// The CLI owns parsing, linking and checking. This module only selects
// the command and maps its output to editor diagnostics.
function isDrawing(text) {
  // Let the drawing reader diagnose an invalid version as well.
  return /^drawings?(?:\s|$)/.test(text.replace(/^(?:\s*#[^\n]*\n|\s)+/u,""));
}
function messages(report,source) {
  const all=[];
  for(const [group,severity] of [["errors","error"],["warnings","warning"]]){
    for(const message of report[group]) {
      let loc,rest=message;
      for(;;){
        const next=rest.match(/^(.+?\.muro):(?:line )?(\d+):\s*(.*)$/s);
        if(!next)break;
        loc=next;
        rest=next[3];
      }
      const id=message.split(/[: ]/,1)[0];
      const declaration=source.split(/\r?\n/).findIndex(s=>{
        const [kind,key]=s.split(/\s+/);
        return kind==="drawing" && key===id;
      });
      all.push({severity,message:loc?.[3]??message,file:loc?.[1],
        line:loc ? Number(loc[2]) : Math.max(1,declaration+1)});
    }
  }
  return all;
}
module.exports={isDrawing,messages};
