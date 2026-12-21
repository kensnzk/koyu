import { gridPoint, levelPoint, SourceError, type Boundary, type Model, type Pt } from "./model.js";
import { spline, spanOn } from "./spline.js";

export type WallRow = { z: number; line: Pt[]; normals: Pt[] };

export function interpolateAt<T extends {z:number}>(rows:T[],h:number,read:(row:T)=>Pt): Pt {
  let j=1;
  while(j<rows.length-1 && h>rows[j]!.z) j++;
  const a=rows[j-1]!, b=rows[j]!, u=(h-a.z)/(b.z-a.z);
  const p=read(a), q=read(b);
  return {x:p.x+(q.x-p.x)*u,y:p.y+(q.y-p.y)*u};
}

export function wallPath(m:Model,b:Boundary,ref:string,from:Pt,end:Pt,z:number,
    base?:ReturnType<typeof spanOn>) {
  const dx=end.x-from.x,dy=end.y-from.y;
  const chord=Math.hypot(dx,dy), len=base?.len ?? chord;
  const tx=dx/chord,ty=dy/chord;
  const drift={x:0,y:0};
  const atBase=(s:number,offset=0):Pt=>{
    if(!base) return {x:from.x+tx*s-ty*offset,y:from.y+ty*s+tx*offset};
    const q=base.byDistance(s);
    return {x:q.x+offset*q.nx,y:q.y+offset*q.ny};
  };
  const stops=[0,len,...(base?.stations ?? [])];
  const rows: {z:number; at:typeof atBase}[]=[];
  const first=b.stations?.[0];
  if(first) {
    const close=(p:Pt,q:Pt)=>Math.hypot(p.x-q.x,p.y-q.y)<1e-5;
    const a=gridPoint(m,first.from), c=gridPoint(m,first.to);
    const reverse=close(a,end)&&close(c,from);
    if(b.stations!.length<2 || levelPoint(m,first.height,first.line)!==z ||
        !(reverse || (close(a,from)&&close(c,end))))
      throw new SourceError(first.line,"Wall stations do not span "+ref,b.file);
    rows.push({z,at:atBase});
    for(const row of b.stations!.slice(1)) {
      const height=levelPoint(m,row.height,row.line);
      const start=gridPoint(m,reverse?row.to:row.from), finish=gridPoint(m,reverse?row.from:row.to);
      if(height<=rows.at(-1)!.z) throw new SourceError(row.line,"Wall station heights must increase on "+ref,b.file);
      const x=start.x-from.x, y=start.y-from.y, u=finish.x-end.x, v=finish.y-end.y;
      if(Math.max(Math.abs(tx*x+ty*y),Math.abs(tx*u+ty*v))>1e-4)
        throw new SourceError(row.line,"Wall station endpoints must move normal to the base on "+ref,b.file);
      const path=row.route;
      if(path) {
        const route=typeof path==="string" ? m.paths!.find(p=>p.path===path)! : path;
        const span=spanOn(spline(m,route),start,finish);
        stops.push(...span.stations.map(d=>len*d/span.len));
        rows.push({z:height,at:(s,offset=0)=>{
          const q=span.byDistance(span.len*s/len);
          return {x:q.x+offset*q.nx,y:q.y+offset*q.ny};
        }});
      } else if (Math.hypot(u-x,v-y)<1e-5) {
        rows.push({z:height,at:(s,o)=>{
          const p=atBase(s,o);
          return {x:p.x+x,y:p.y+y};
        }});
        if(b.stations!.length===2) {
          drift.x=x/(height-z);
          drift.y=y/(height-z);
          rows.length=0;
        }
      } else {
        // The displaced path is P(s) + startOffset + s * delta.
        // Its tangent changes by delta at every station, including
        // both one-sided tangents at a corner.
        const deltaX=(u-x)/len, deltaY=(v-y)/len;
        const normal=(nx:number,ny:number)=>{
          const vx=nx-deltaY, vy=ny+deltaX, size=Math.hypot(vx,vy);
          if(size<1e-8) throw new SourceError(row.line,"A displaced wall station has a singular tangent on "+ref,b.file);
          return {x:vx/size,y:vy/size};
        };
        const offsetNormal=(nx:number,ny:number)=>{
          const r2=nx*nx+ny*ny;
          if(r2<=1+1e-12) return normal(nx,ny);
          // A miter n intersects the two unit normals on n·p = 1.
          // Recover those normals and intersect the displaced offsets.
          const k=Math.sqrt(r2-1);
          const left=normal((nx-k*ny)/r2,(ny+k*nx)/r2);
          const right=normal((nx+k*ny)/r2,(ny-k*nx)/r2);
          const scale=1+left.x*right.x+left.y*right.y;
          if(scale<1e-7) throw new SourceError(row.line,"A displaced wall doubles back on "+ref,b.file);
          return {x:(left.x+right.x)/scale,y:(left.y+right.y)/scale};
        };
        rows.push({z:height,at:(s,o=0)=>{
          const q=base?.byDistance(s), p=q ?? atBase(s);
          const n=offsetNormal(q?.nx ?? -ty,q?.ny ?? tx);
          return {x:p.x+x+deltaX*s+o*n.x,y:p.y+y+deltaY*s+o*n.y};
        }});
      }
    }
  }
  const point=(s:number,h:number,offset=0)=>{
    if(rows.length) return interpolateAt(rows,h,q=>q.at(s,offset));
    const p=atBase(s,offset);
    return {x:p.x+drift.x*(h-z),y:p.y+drift.y*(h-z)};
  };
  const knots=rows.slice(1,-1).map(r=>r.z);
  function table(distances:number[]):WallRow[]|undefined {
    return rows.length ? rows.map(r=>{
      const line=distances.map(d=>r.at(d));
      const normals=distances.map((d,i)=>{
        const q=r.at(d,1);
        return {x:q.x-line[i]!.x,y:q.y-line[i]!.y};
      });
      return {z:r.z,line,normals};
    }) : undefined;
  }
  return {len,tx,ty,drift,point,stops,knots,table,custom:rows.length>0};
}
