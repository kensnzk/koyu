import { canonicalBoundaryOrder, canonicalSegOrder, type Model } from "../core/model.js";
import type { Form } from "../core/derive.js";
import { openingGroups } from "./schedule.js";
import { esc, subjectAttrs } from "./sheet.js";
import { textWidth } from "./paper.js";
import type { Drawing,View } from "./print.js";
import { wording,type Language } from "./language.js";

function capacity(view:View,height:number) {
  return Math.min(Number(view.opts.get("rows")??Infinity),Math.floor(height/9)-1);
}

export function table(headings:string[],weights:number[],rows:string[][],width:number,height:number,view:View,language:Language) {
  const t=wording(language);
  const count=capacity(view,height);
  if(count<1 || !rows.length) throw Error("Empty selection or insufficient paper for "+view.kind);
  const total=weights.reduce((a,b)=>a+b,0);
  const result:string[]=[];
  for(let first=0;first<rows.length;first+=count){
    const batch=rows.slice(first,first+count);
    const cells=[headings.map(t),...batch];
    const h=9*cells.length;
    let svg=`<rect width="${width}" height="9" fill="#e5edef"/>`;
    let x=0;
    for(const [j,w] of weights.entries()){
      const size=width*w/total;
      if(size<12) throw Error("Narrow column "+headings[j]);
      svg+=`<path d="M${x},0V${h}" stroke="#76858b" stroke-width=".15"/>`;
      for(const [i,row] of cells.entries()){
        const value=row[j]??"";
        const need=textWidth(value,3);
        if(need>1.65*(size-4)) throw Error("Widen "+headings[j]+" for "+value);
        const fit=need>size-4 ? ` textLength="${size-4}" lengthAdjust="spacingAndGlyphs"`:"";
        svg+=`<text ${subjectAttrs("cell",String(first+i)+"/"+headings[j])} x="${x+2}" y="${i*9+5.7}" font-size="3"${fit}>${esc(value)}</text>`;
      }
      x+=size;
    }
    for(let y=9;y<h;y+=9) svg+=`<path d="M0,${y}H${width}" stroke="#76858b" stroke-width=".15"/>`;
    result.push(svg+`<rect width="${width}" height="${h}" stroke="#263e47" fill="none" stroke-width=".25"/>`);
  }
  return result;
}

export function indexPages(drawings:Drawing[],width:number,height:number,view:View,language:Language) {
  return table(["SHEET","TITLE","SCALE","REVISION","ISSUED","CHANGE"],[1.15,3.4,1.5,1,1.5,3],
    drawings.map(d=>[d.id,d.title,[...new Set(d.views.map(v=>"1/"+v.scale))].join(", "),
      d.info.revision??"",d.info.issued??"",d.info.change??""]),width,height,view,language);
}

function scheduleData(model:Model,form:Form,w:number,v:View,lang:Language) {
  const t=wording(lang),rows:string[][]=[];
  const include=(level?:string)=>v.target==="all"||level===v.target;
  if(v.kind==="finishes"){
    const boundaries=canonicalBoundaryOrder(model);
    for(const s of form.spaces){
      if(!include(s.level)||s.void) continue;
      const room=model.spaces.get(s.path)!;
      function finish(id:string,q:typeof room.attrs,base:typeof room.attrs={}) {
        const a={...base,...q};
        rows.push([s.path,id,...[a.floor,a["finish.wall"],a["finish.ceiling"],a.spec].map(n=>String(n??""))]);
      }
      finish(t("ROOM"),room.attrs);
      for(const [i,a] of room.areas.entries()) finish(String(a.attrs.name??i+1),a.attrs,room.attrs);
      const seen=new Set<number>();
      for(const b of form.boundaries) if((s.path===b.a||s.path===b.b)&&!seen.has(b.boundary)) {
        seen.add(b.boundary);
        const source=boundaries[b.boundary],a=source?.attrs;
        if(source) for(const [i,seg] of canonicalSegOrder(source).entries()){
          const patch=form.segs.find(p=>p.boundary===b.boundary && p.index===i);
          if(patch && (seg.attrs.spec||seg.attrs["finish.wall"]))
            rows.push([s.path,patch.ref,"",String(seg.attrs["finish.wall"]??""),"",String(seg.attrs.spec??"")]);
        }
        if(a?.spec || a?.["finish.wall"]) rows.push([s.path,b.ref,"",String(a["finish.wall"]??""),"",String(a.spec??"")]);
      }
    }
    return {headings:["ROOM","REGION","FLOOR","WALL FINISH","CEILING FINISH","SPEC"],weights:[2,3,1.5,1.6,1.6,2],rows};
  }
  const groups=openingGroups(model,form);
  const placed=new Map<string,string>();
  for(const g of groups){
    const selected=g.members.filter(o=>include(o.level));
    if(!selected.length) continue;
    for(const o of selected) placed.set(o.ref,o.level??"");
    rows.push([t("OPENING"),g.code,g.sample.asset??"",g.sample.detail??"",String(selected.length),
      [...new Set(selected.map(o=>o.level))].join(", ")]);
  }
  const counts=new Map<string,{name:string[];refs:string[]}>();
  function add(name:string[],ref:string) {
    const key=JSON.stringify(name);
    if(!counts.has(key)) counts.set(key,{name,refs:[]});
    counts.get(key)!.refs.push(ref);
  }
  const ceilings=form.spaces.flatMap(s=>{
    const d=s.detail && form.details?.find(q=>q.name===s.detail);
    return d ? [{...d,ref:s.path,level:s.level}] : [];
  });
  for(const d of [...ceilings,...form.joints??[],...form.detailInstances??[]]){
    const level="room" in d ? placed.get(d.ref)??model.spaces.get(d.room as string)?.level:d.level;
    if(!include(level)) continue;
    const seen=new Set<string>();
    for(const p of d.shapes){
      if(p.kind!=="part" || seen.has(p.id)) continue;
      seen.add(p.id);
      add([t("PART"),p.id,p.material,d.name],d.ref);
    }
  }
  for(const c of form.components??[]) if(include(c.level)) add([t("COMPONENT"),c.asset,c.asset,""],c.space+"/"+c.area);
  for(const {name,refs} of counts.values()){
    let chunk="",count=0;
    const cell=w*4/11-4;
    for(const ref of refs){
      if(chunk && textWidth(chunk+", "+ref,3)>cell){
        rows.push([...name,String(count),chunk]);chunk="";count=0;
      }
      chunk+=(chunk?", ":"")+ref;count++;
    }
    rows.push([...name,String(count),chunk]);
  }
  return {headings:["KIND","CODE","MATERIAL / TYPE","DETAIL","QTY","PLACEMENTS"],weights:[1.3,1.3,1.8,1.8,.8,4],rows};
}

export function schedules(model:Model,form:Form,w:number,h:number,v:View,lang:Language) {
  const {headings,weights,rows}=scheduleData(model,form,w,v,lang);
  return table(headings,weights,rows,w,h,v,lang);
}

export function tablePageCount(model:Model,form:Form,drawings:Drawing[],view:View,
  viewport:{width:number,height:number},lang:Language) {
  const {width,height}=view.box??viewport;
  const count=capacity(view,height-(view.opts.get("caption")?8:0));
  if(count<1) return 0;
  const size=view.kind==="index" ? drawings.length : scheduleData(model,form,width,view,lang).rows.length;
  return Math.ceil(size/count);
}
