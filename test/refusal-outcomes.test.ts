import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SourceError } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { deriveBase } from "../src/core/derive.js";

const room=`muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 100 h:3000 slab:200
level R 4100 slab:200
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
`;
const south="boundary /L1/room /out edge:S\n";
// Identify the responsible declaration in the input. Shifting every line
// checks that diagnostics follow the statement even when it is indented.
function refuses(input:string,owner:string,reason:RegExp){
  for(const text of [input,"# Project\n\n"+input]){
    const lines=text.split("\n").flatMap((s,i)=>s.includes(owner)?[i+1]:[]);
    assert.equal(lines.length,1,owner);
    assert.throws(()=>deriveBase(parse(text)),(e:unknown)=>{
      assert.ok(e instanceof SourceError,String(e));
      assert.match(e.raw,reason,owner);
      assert.equal(e.line,lines[0],e.message);
      return true;
    },owner);
  }
}

test("K21 G03 G31 A path point, trim, tolerance or lining error belongs to the offending row",()=>{
  const roof=room+"roof /upper level:L1 type:flat eave-z:3900 t:200\n";
  refuses(room+"path /front X1,Y1 cubic 4000,-800 X3,Y1","path /front",/^Expected a path point at position 5/);
  refuses(room.replace("2.0.0","1.9")+"path /one X1,Y1 X3,Y1","path /one",/^Expected a unique path .*2\.0\.0/);
  refuses(roof+"  trim W /edge","trim W",/^Expected trim .*offset/);
  refuses(roof+"  tolerance 0","tolerance 0",/^Expected a positive surface tolerance in mm/);
  refuses(roof+"  lining -1 30","lining -1",/^Expected lining gap thickness/);
});

test("G11 K21 Wall station and attachment errors identify the responsible row and host",()=>{
  const edge=room+south;
  refuses(room+"  attach Q Foot at:0.5 span:600","attach Q",/^Use attach below a .* wall boundary/);
  refuses(edge+"  attach Foot","attach Foot",/^Expected attach <label> <detail>/);
  refuses(edge+"  line X1,Y1 X3,Y1\n  line X1,Y1 X3,Y1 # second","second",/^One boundary carries one line: .*\/L1\/room.*\/out/);
  const wall=edge+"  line X3,Y1 X1,Y1 z:L1\n  line X3,Y1+500 X1,Y1-100 z:R";
  refuses(wall.replace("z:L1","z:L1+20"),"z:L1+20",/^Wall stations do not span/);
  refuses(wall.replace("X1,Y1-100","X1+10,Y1-100"),"z:R",/^Wall station endpoints must move normal/);
});

test("G19 G21 G23 Area syntax, profile extent and unsupported levels identify the owning declaration",()=>{
  const area=room+"  area X2..X3 Y1..Y2 name:bay ";
  refuses(area+'floor-z:"X2,L1 Y2,L1"',"name:bay",/^Use one grid axis per profile/);
  refuses(area+'floor-z:"X1,L1 X3,L1"',"name:bay",/^Ordered stations must span the host/);
  refuses(area.replace("2.0.0","1.9")+"floor-z:L1+100","space /L1/room",/^Surface elevations require muro 2\.0\.0/);
  refuses(area.replace("Y1..Y2\n","Y1..Y2 outside:1\n")+"ceiling-z:L1+2200","name:bay",/^A local ceiling needs an indoor ceiling/);
  refuses(area+'floor-z:"X2,L1 X3,L1-200"',"space /L1/room",/^Floor profile crosses the slab underside/);
  refuses(room+"  area cell:X1,Y1;X2,Y1;X2,Y2 path:/bay name:overlap","area cell",/^Use one area outline before the attributes/);
});

test("G01 G16 G29 The column section and incompatible ceiling axes retain their own line numbers",()=>{
  refuses(room+"column 500 L1 at:X1,Y1\n  section R w:400 d:500","section R",/^Column section levels must belong to the column/);
  const incl=room.replace("level L1",`axis D1 X1,Y1 X1+1000,Y1-1000
axis D2 X1,Y1 X3,Y2
axis D3 X3,Y2 X3+1000,Y2-1000
level L1`);
  refuses(incl+"  ceiling D1,L1+3000 X1,L1+2700 D3,L1+3000","ceiling D1",/^Use one grid family or parallel named axes/);
  refuses(incl+"  ceiling D1,L1+3000 D2,L1+2700 D3,L1+3000","ceiling D1",/^Profile axes must be parallel/);
});

test("D06 D14 D16 A misplaced or incompatible opening value identifies its declaration or placement",()=>{
  const types=readFileSync("conformance/cases/typed-details/main.muro","utf8");
  const edit=(a:string,b:string)=>types.replace(a,b);
  refuses(edit("top:H.y","# missing"),"# missing",/^Expected bind opening width:.* bottom:.* top:/);
  refuses(edit("style:fixed","style:fixed insert:left"),"asset W window",/^Set scope and insert on the opening placement/);
  refuses(types+"\nasset X component detail:Bay","asset X",/^A detail requires a .* door or window/);
  refuses(types+"\nasset X door detail:Bay","asset X",/^A door detail must start at floor level/);
  refuses(edit("w:1800","w:1750"),"door Pair",/^Asset Pair requires w:1750 but detail Entry gives w:1800/);
  refuses(edit("window W","window W w:2200"),"window W w",/^A detail supplies both opening dimensions/);
  refuses(edit("detail:Entry","detail:absent"),"detail:absent",/^Unknown opening detail: absent/);
  refuses(room+south+"  door w:1000 h:2100 sill:-1","sill:-1",/^Expected a nonnegative sill/);
});
