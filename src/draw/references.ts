import { projectionKind } from "./view-fields.js";
import type { Form } from "../core/derive.js";
import type { Model } from "../core/model.js";
import { defaultLook, type SectionLine } from "../core/section.js";
import { esc, subjectAttrs, type DrawingSheet } from "./sheet.js";
import type { Drawing, View } from "./print.js";
import { inside, textWidth, overlaps, type Box } from "./paper.js";

export function links(view:View, drawings:Drawing[]){
  return (view.opts.get("refs")?.split(",")??[]).map(id=>{
    const page=drawings.find(d=>d.id===id);
    if(!page || page.views.length!==1) throw Error("Reference needs a single view on "+id);
    return {id,view:page.views[0]!};
  });
}

type Position = {cut:SectionLine} | {axis:"X"|"Y";at:number;look?:string};
export function cutLine(p:Position) {
  if("cut" in p) return p.cut;
  const look=p.look??defaultLook(p.axis);
  return p.axis==="X" ? {x1:p.at,y1:0,x2:p.at,y2:look==="W"?1:-1} :
    {x1:0,y1:p.at,x2:look==="N"?1:-1,y2:p.at};
}

export function detailHosts(form:Form,v:View){
  const name=v.opts.get("for")?.normalize("NFC");
  const hosts=[...form.detailInstances??[],...form.joints??[]].filter(d=>d.name===v.target.normalize("NFC") &&
    (!name || name===d.ref || name===d.label));
  if(name && hosts.length!==1) throw Error("Missing or ambiguous detail placement "+name);
  return hosts;
}

/** References use the same directed section line and world-to-paper transform as their views. */
export function calls(model:Model, form:Form, view:View, drawings:Drawing[], sheet:DrawingSheet, box:Box,
    position:(m:Model,at:string,look?:string)=>Position) {
  const [a,,,d,x0,y0]=sheet.modelToSheet;
  const sx=(x:number)=>x*a+x0,sy=(y:number)=>y*d+y0;
  const occupied:Box[]=sheet.labelBounds?.slice()??[];
  const out:string[]=[];
  function label(id:string,x:number,y:number,line:string) {
    const w=textWidth(id,11)+12;
    const px=Math.min(Math.max(x,box.x+w/2+2),box.x+box.width-w/2-2);
    for(const delta of [0,22,-22,44,-44,66,-66]) {
      const py=Math.max(box.y+11,Math.min(y,box.y+box.height-11))+delta;
      const r={x:px-w/2,y:py-9,width:w,height:18};
      if(!inside({...r,x:r.x-box.x,y:r.y-box.y},box.width,box.height)||occupied.some(b=>overlaps(b,r))) continue;
      occupied.push(r);
      out.push(`<g ${subjectAttrs("reference",id)} stroke="#385967" stroke-width=".85" fill="none">${line}<path d="M${x} ${y} L${px} ${py}"/><rect x="${r.x}" y="${r.y}" width="${w}" height="18" rx="9" fill="white"/><text x="${px}" y="${py+4}" font-size="11" text-anchor="middle" stroke="none" fill="#162b34">${esc(id)}</text></g>`);
      return;
    }
    throw Error("No space for reference "+id);
  }
  for(const {id,view:v} of links(view,drawings)){
    const plan=projectionKind(view.kind)==="plan";
    if(plan && projectionKind(v.kind)==="section"){
      const q=cutLine(position(model,v.target,v.opts.get("look")));
      const x=sx(q.x1),y=sy(q.y1),dx=(q.x2-q.x1)*a,dy=(q.y2-q.y1)*d, len=Math.hypot(dx,dy);
      const ux=dx/len,uy=dy/len;
      let lo=-Infinity,hi=Infinity;
      for(const [o,u,c,l] of [[x,ux,box.x,box.width],[y,uy,box.y,box.height]] as const){
        if(Math.abs(u)<1e-8){ if(o<c || o>c+l) lo=Infinity; continue; }
        const start=(c+26-o)/u,end=(c+l-26-o)/u;
        lo=Math.max(lo,Math.min(start,end)); hi=Math.min(hi,Math.max(start,end));
      }
      if(!(lo<hi)) throw Error("Cut "+id+" misses plan");
      const x1=x+lo*ux,y1=y+lo*uy,x2=x+hi*ux,y2=y+hi*uy;
      let line=`<path d="M${x1} ${y1} L${x2} ${y2}" stroke-dasharray="14 5 2 5"/>`;
      for(const [u,w] of [[x1,y1],[x2,y2]] as const)
        line+=`<path transform="translate(${u} ${w}) rotate(${Math.atan2(uy,ux)*180/Math.PI})" d="M0 0 V-15 M-3 -9 L0 -15 L3 -9" stroke-width="1.5"/>`;
      label(id,x1+14*ux,y1+14*uy,line);
    } else if (v.kind==="detail") {
      let count=0;
      for(const host of detailHosts(form,v)){
        const o=form.openings.find(q=>q.ref===host.ref);
        const p="origin" in host ? host.origin : o && {x:o.cx,y:o.cy};
        if(!p) continue;
        let x=sx(p.x),y=sy(p.y);
        if(plan){
          if(("level" in host ? host.level : o?.level)!==view.target) continue;
        }else{
          if(!sheet.svg.includes(subjectAttrs(o?"opening":"joint",host.ref))) continue;
          const pos=position(model,view.target,view.opts.get("look"));
          const q=cutLine(pos),dx=q.x2-q.x1,dy=q.y2-q.y1;
          x=sx(((p.x-q.x1)*dx+(p.y-q.y1)*dy)/Math.hypot(dx,dy));
          const range=host.shapes.flatMap(s=>s.view==="section" && "start" in s ? [s.start.y,...s.segments.map(t=>t.end.y)]:[]);
          y=sy("datum" in host ? host.datum+(range.length?(Math.min(...range)+Math.max(...range))/2:0) : (o!.z0+o!.z1)/2);
        }
        if(x<box.x || x>box.x+box.width || y<box.y || y>box.y+box.height) continue;
        label(id,x+42,y-33,`<circle cx="${x}" cy="${y}" r="12"/><path d="M${x+9} ${y-8} l33 -25"/>`);
        count++;
      }
      if(!count) throw Error("No matching placement for detail "+id+" in "+view.target);
    } else if(plan && v.kind==="schedule") {
      label(id,box.x+box.width-46,box.y+23,"");
    } else throw Error("Invalid target "+id+" for "+view.kind);
  }
  return out.join("");
}
