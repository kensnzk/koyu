import type { Measurements } from "./draw/drafting.js";
import type { View } from "./draw/print.js";
import type { DetailShape } from "./core/detail.js";
import type { Pt } from "./core/model.js";
import { r2, subjectAttrs } from "./draw/sheet.js";

type Stroke=Extract<DetailShape,{segments:unknown}>;
const near=(x:number,y:number)=>Math.abs(x-y)<1e-6;

// The printed panels may translate together to fit notes. One translation
// must explain every point in the same panel, including curve controls.
// Read only the absolute commands emitted by the detail and schedule writers.
export function measuredStrokes(svg:string,shapes:Stroke[],scale:number){
  let origin:Pt|undefined;
  for(const s of shapes){
    const tag='<path '+subjectAttrs(s.kind,s.id)+' ';
    const start=svg.indexOf(tag);
    if(start<0 || svg.indexOf(tag,start+1)!==-1)return s.id;
    const path=svg.slice(start,svg.indexOf(">",start)).match(/ d="([^"]*)"/)?.[1];
    if(!path)return s.id;
    const tokens=path.replace(/([MLCAZ])/g," $1 ").trim().split(/\s+/);
    let i=0;
    const num=()=>Number(tokens[i++]);
    function point(p:Pt){
      const x=num()-p.x*scale,y=num()+p.y*scale;
      origin??={x,y};
      return near(x,origin.x)&&near(y,origin.y);
    }
    if(tokens[i++]!=="M" || !point(s.start))return s.id;
    for(const edge of s.segments){
      const command=tokens[i++];
      if(edge.kind==="arc"){
        const radius=edge.radius*scale;
        if(command!=="A" || !near(num(),radius) || !near(num(),radius) || num()!==0 ||
           num()!==Number(edge.large) || num()!==Number(!edge.ccw))return s.id;
      }else if(edge.kind==="cubic"){
        if(command!=="C" || !point(edge.c1) || !point(edge.c2))return s.id;
      }else if(command!=="L")return s.id;
      if(!point(edge.end))return s.id;
    }
    if((s.kind==="part" && tokens[i++]!=="Z") || i!==tokens.length)return s.id;
  }
}

// Match the view's own wrapper, before any nested transforms, symbols or
// imported artwork. Paper units on a schedule are already millimetres.
export function printedScale(svg:string,scale:number){
  const factor=svg.match(/^(?:[^>]*>)(?:<text [^>]+>[^<]*<\/text><g transform="translate\(0 8\)">)?<g transform="translate\([^"]+\) scale\(([^)]+)\)">/)?.[1];
  return near(Number(factor)*scale,1);
}

export function groupAt(svg:string,marker:string){
  const start=svg.indexOf(marker);
  if(start<0)return "";
  const groups=/<g\b|<\/g>/g;
  groups.lastIndex=start;
  let depth=1;
  for(let m;(m=groups.exec(svg));){
    depth+=m[0]==="<g"?1:-1;
    if(depth===0)return svg.slice(start,m.index);
  }
  return "";
}

type Contour=Measurements["contours"][number];

// Ignore clipped background shapes and lettering as we walk the page in
// paint order. Each required visible contour consumes its own path.
function follows(path:string,c:Contour,origin:Pt,scale:number,rounded=false){
  const plot=rounded?r2:(n:number)=>n;
  const command=/([MLCAZ])([^MLCAZ]*)/g;
  for(const ring of c.rings){
    for(let j=0;j<ring.length;j++){
      const m=command.exec(path);
      if(!m || (j===0 ? m[1]!=="M" : m[1]==="M" || m[1]==="Z"))return false;
      const pair=m[2]!.trim().split(/\s+/);
      const p=ring[j]!;
      if(!near(Number(pair.at(-2)),plot(origin.x+scale*p.x)) || !near(Number(pair.at(-1)),plot(origin.y-scale*p.y)))return false;
    }
    if(c.closed && command.exec(path)?.[1]!=="Z")return false;
  }
  return command.lastIndex===path.length;
}

// The role locates the rectangle. Read the actual plotted dimensions independently
// of the schedule labels, attribute order and pen width.
export function openingOutline(card:string,scale:number,width:number,height:number) {
  const boxes=card.match(/<rect\b[^>]*\sdata-role="opening-outline"[^>]*>/g);
  if(boxes?.length!==1)return false;
  const box=boxes[0]!;
  const w=Number(box.match(/\swidth="([^"]+)"/)?.[1]);
  const h=Number(box.match(/\sheight="([^"]+)"/)?.[1]);
  return Math.abs(w*scale-width)<.01 && Math.abs(h*scale-height)<.01;
}

export function printedDimensions(svg:string) {
  return Array.from(svg.matchAll(/<g data-dims="([^"]+)">([^]*?)<\/g>/g), match=>{
    const body=match[2]!;
    const ticks=Array.from(body.matchAll(/<path d="M([^ ]+) -2V/g),m=>Number(m[1]));
    const labels=Array.from(body.matchAll(/<text\b[^>]* data-mm="([^"]+)"[^>]*>([^<]*)<\/text>/g));
    return {kind:match[1]!,ticks,labels};
  });
}

export function checkPrintedGeometry(svg:string,v:View,measure:Measurements,scale:number,problem:(m:string)=>void,
    rows=printedDimensions(svg)){
  const {origin,contours,axes,heights}=measure;
  if(!origin)return;
  const paths=/<path [^>]*?\bd="(M[^"]+)"/g;
  for(const contour of contours){
    let match;
    do{
      match=paths.exec(svg);
      if(!match){problem("printed contour mismatch for "+contour.subject);return;}
    }while(!follows(match[1]!,contour,origin,scale,measure.rounded));
  }
  let n=0;
  for(const [axis,values] of axes.entries()){
    const sorted=[...new Set(values)].sort((a,b)=>a-b);
    if(sorted.length<2)continue;
    const how=v.opts.get("dims");
    for(const kind of how==="both"?["chain","overall"]:[how]){
      const row=rows[n++];
      const points=kind==="chain"?sorted:[sorted[0]!,sorted.at(-1)!];
      if(!row || row.kind!==kind || row.ticks.length!==points.length ||
         !points.every((p,j)=>near(row.ticks[j]!,p*scale+(axis?-origin.y:origin.x))))
        problem("missing or misplaced "+kind+" grid witnesses");
    }
  }
  if(rows.length!==n)problem("wrong number of dimension rows");
  if(heights){
    const labels=new Map<string,number>();
    for(const [key,values] of heights)for(const z of values)
      labels.set(key.slice(0,3)+(z>=0?"+":"")+r2(z),origin.y-z*scale);
    for(const mark of svg.matchAll(/<g data-level="([^"]+)"[^>]*><path d="M[^ ]+ ([^h]+)h6[^>]*\/><text [^>]+>([^<]*)<\/text>/g)){
      const label=mark[1]!,y=labels.get(label);
      if(y===undefined || label!==mark[3] || !(Math.abs(y-Number(mark[2]))<=.005001))
        problem("printed level mismatch "+label);
      labels.delete(label);
    }
    if(labels.size)problem("missing level "+labels.keys().next().value);
  }
}
