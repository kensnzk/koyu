import type { Pt } from "../core/model.js";
export type Box = { x:number; y:number; width:number; height:number };

export function overlaps(a:Box,b:Box) {
  return a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height;
}

export function inside(b:Box, width:number, height:number) {
  return b.x>=0 && b.y>=0 && b.x+b.width<=width+1e-8 && b.y+b.height<=height+1e-8;
}

// Conservative advances for the sheet's sans-serif font. No installed font
// metrics are required to validate a set on another machine.
export function textWidth(value:string, size:number) {
  return [...value].reduce((sum,c) => sum + size * (
    /[\p{M}\u200d\ufe0f]/u.test(c) ? 0 : /[\uff61-\uff9f]/u.test(c) ? .5 :
    /[ilI.,' /\-:]/.test(c) ? .35 : /[MWmw]|[^\x00-\x7f]/.test(c) ? 1 :
    /[A-Z]/.test(c) ? .8 : .63
  ),0);
}

export function textBox(x:number,y:number,value:string,size:number,rotation=0): Box {
  const w=textWidth(value,size), a=rotation*Math.PI/180;
  const c=Math.cos(a), s=Math.sin(a);
  const dx:number[]=[], dy:number[]=[];
  for (const u of [0,w]) for (const v of [-size,.25*size]) {
    dx.push(u*c-v*s);
    dy.push(u*s+v*c);
  }
  return { x:x+Math.min(...dx), y:y+Math.min(...dy), width:Math.max(...dx)-Math.min(...dx),
    height:Math.max(...dy)-Math.min(...dy) };
}

export function crosses(p:Pt,q:Pt,b:Box) {
  let lo=0,hi=1;
  for (const [v,d,min,max] of [[p.x,q.x-p.x,b.x,b.x+b.width],[p.y,q.y-p.y,b.y,b.y+b.height]] as const) {
    if (!d) {
      if (v<min || v>max) return false;
    } else {
      const u=(min-v)/d, t=(max-v)/d;
      lo=Math.max(lo,Math.min(u,t));
      hi=Math.min(hi,Math.max(u,t));
    }
  }
  return lo<=hi;
}
