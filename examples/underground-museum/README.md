# Underground Museum

![Cutaway of the galleries, court and sculpture wing](figures/museum.jpg)

The museum occupies three basement levels around an elliptical court.
A link on B1 and B2 connects the main building to a sculpture wing
rotated 23°. Visitors enter from the west at B1. Deliveries arrive
from the east at B3.

The [building](main.muro) uses muro 2.0.0. The [drawing set](drawings.muro)
uses drawing 1.0.0. Each excerpt links to its lines in the complete
example. Keep the files together so that imports resolve.

## Print the sheets

Run these commands from this directory with `koyu` on your PATH.
The installed package includes this directory at
`node_modules/@kensnzk/koyu/examples/underground-museum`.

```sh
koyu check main.muro --strict
koyu sheet drawings.muro --check --json
koyu sheet drawings.muro --id A-111 -o out
koyu sheet drawings.muro -o out --pdf museum.pdf
```

The last command writes the SVG sheets and a 25-page A2 PDF.
[PDF printing](https://github.com/kensnzk/koyu/blob/main/docs/reference/cli/sheet.md)
requires Chrome or Chromium and Python with PyMuPDF. The two model views
are separate renders of the derived solids. The PNG previews below
come from the printed sheets.

## Grids and levels

![A-102. B2 galleries, link and sculpture hall](figures/A-102.png)

The X and Y grids locate the main building. The origin of frame AB
lies 11,000 mm east of X10 and 700 mm south of Y4. The three basement floors are
4,200 mm apart. In `B2..B3` after an A range, B2 is a grid line.
In the path `/B2/sculpt`, B2 is a level.

[main.muro](main.muro#L6-L12)

```muro
grid X -18000 -12000 -6000 0 8400 16800 25200 33600 39600 45600
grid Y -18000 -16900 -10350 -4100 0 9000 14400 21000 29400
frame AB at:X10+11000,Y4-700 angle:23 A:0,6000,14400,22800,28800 B:-10200,0,13800,23400
level B3 -12600 h:3300 slab:550 underground:1
level B2 -8400 h:3450 slab:640 underground:1
level B1 -4200 h:3200 slab:420 underground:1
level GL 0 slab:620
```

## Column lines and beams

![Columns in grey, beams in ochre and the two foundation levels in dark grey](figures/skeleton.jpg)

The [structural members](structure.muro) share the room grids. This
view isolates columns, beams and foundations. It omits the walls and
slabs that also support the building. Member sizes illustrate the
notation and have no structural certification.

Y2 lines up the columns behind the inclined glass wall. Y3 and Y4
flank the ramp. The column beside the workshop door moves 1,800 mm
east of X9. The floor beams start 80 mm below the floor datum.

[structure.muro](structure.muro#L75-L81)

```muro
column 700 B3..B1 x:X2,X3,X4,X5,X6,X7,X8,X9 y:Y2
column 700 B3..B1 x:X2,X3,X4,X5,X6,X7,X8 y:Y3
column 700 B3..B1 at:X9+1800,Y3
column 700 B3..B1 x:X2,X3,X4,X5,X6,X7,X8,X9 y:Y4
beam /south/windowLower level:B2 from:X1,Y2 to:X10,Y2 w:800 d:970 top:-80
beam /south/windowMiddle level:B1 from:X1,Y2 to:X10,Y2 w:800 d:970 top:-80
beam /south/windowUpper level:GL from:X1,Y2 to:X10,Y2 w:800 d:1050
```

At the stair, the north beams move 400 mm past Y6 to clear the
landing. Their west and east ends stay on the same references
at each level.

[structure.muro](structure.muro#L64-L66)

```muro
beam /west/northLower level:B2 from:X1,Y6+400 to:X4+400,Y6+400 w:650 d:870 top:-80
beam /west/northMiddle level:B1 from:X1,Y6+400 to:X4+400,Y6+400 w:650 d:870 top:-80
beam /west/northUpper level:GL from:X1,Y6+400 to:X4+400,Y6+400 w:650 d:950
```

## Entrance, link and delivery lane

![A-101. B1 approach and upper walk](figures/A-101.png)

The approach and link each measure 6,000 mm between wall centrelines.
The link uses two parallel offsets from Y5. Their intersections with
the rotated A1 line define its east end on both floors.

[west.muro](west.muro#L2-L7)

```muro
space /site/cut approach level:B1 X1-24000..X1 Y5+1500..Y6-1500 name:Approach floor:"Exposed aggregate"
boundary /site/cut /site/road edge:W type:open
boundary /site/cut /out edge:N t:420
  top GL
boundary /site/cut /out edge:S t:420
  top GL
```

[wing.muro](wing.muro#L3-L5)

```muro
space /B2..B1/link corridor cell:X10,Y5-1500;A1,Y5-1500;A1,Y5+4500;X10,Y5+4500 name:Link floor:Granite
boundary /B2..B1/east /B2..B1/link type:open
boundary /B2..B1/link /out t:420
```

The bridge beams follow the parallel edges. At the far end, each
column uses the intersection of an A line and a Y line. The explicit
frame rotates the column section to match the wing.

[structure.muro](structure.muro#L95-L102)

```muro
column 750 B3..B1 at:X10-150,Y5-1500
column 750 B3..B1 at:X10-150,Y5+4500
column 750 B2..B1 at:A1+120,Y5-1500 frame:AB
column 750 B2..B1 at:A1+120,Y5+4500 frame:AB
beam /link/baseSouth level:B2 from:X10-150,Y5-1500 to:A1-700,Y5-1500 w:650 d:1270 top:-80
beam /link/baseNorth level:B2 from:X10-150,Y5+4500 to:A1-700,Y5+4500 w:650 d:1270 top:-80
beam /link/south level:B1 from:X10-150,Y5-1500 to:A1+120,Y5-1500 w:650 d:1270 top:-80
beam /link/north level:B1 from:X10-150,Y5+4500 to:A1+120,Y5+4500 w:650 d:1270 top:-80
```

![A-103. B3 delivery lane and apron](figures/A-103.png)

The lane has parallel sides 6,000 mm apart and ends at the oblique
site line NE. Its paving and the 12 m square apron share the B3 datum.

[east.muro](east.muro#L49-L54)

```muro
axis NE X10+12700,Y9+15800 X10+43400,Y9+3500
space /site/loading approach level:B3 cell:X10,Y9+4200;NE,Y9+4200;NE,Y9+10200;X10,Y9+10200 outside:1 name:"Delivery lane"
  area cell:X10,Y9+4200;NE,Y9+4200;NE,Y9+10200;X10,Y9+10200 name:Paving floor-z:B3 floor:Concrete
space /site/apron court level:B3 X8..X10 Y9..Y9+12000 outside:1 name:"Loading apron"
  area X8..X10 Y9..Y9+12000 name:Paving floor-z:B3 floor:Concrete
boundary /site/apron /site/loading type:open
```

## Court and lowered gravel bed

Four cubic curves approximate an ellipse centred on X6, Y5+4500.
Each span starts and ends on grid references. The first coordinate
of each control point runs along the chord from its start. The second
measures the distance to the left of the chord, with negative values
on the right.

[court.muro](court.muro#L3-L6)

```muro
path /north X4+6900,Y6 cubic 5467.619,2485.281 14332.381,2485.281 X8-6900,Y6
path /south X4+6900,Y5 cubic 5467.619,-2485.281 14332.381,-2485.281 X8-6900,Y5
path /west X4+6900,Y5 cubic 2485.281,5467.619 6514.719,5467.619 X4+6900,Y6
path /east X8-6900,Y5 cubic 2485.281,-5467.619 6514.719,-5467.619 X8-6900,Y6
```

The gravel sits 80 mm below B3. The court remains open above it.

[court.muro](court.muro#L10-L13)

```muro
space /B3/gravel garden X6-4800..X6+4800 Y5+3600..Y6-3600 name:"Gravel bed" outside:1
  area X6-4800..X6+4800 Y5+3600..Y6-3600 floor-z:B3-80 name:"Gravel base" floor:Gravel
boundary /B3/court /B3/gravel type:open
space /B2..B1/court outside:1 name:"Open court"
```

## Gallery entrances and curved partition

![A-111. B2 gallery entrances and the passage between galleries](figures/A-111.png)

The shared partition starts with an arc and ends with a cubic curve.
Both floors use the same path. A crossing interrupts the wall between
Y7+5100 and Y9-5100. The crossing is walkable at B2 and open above.

[north.muro](north.muro#L2)

```muro
path /partition X6,Y7 arc X6+850,Y7+2550 X6,Y7+5100 X6,Y9-5100 cubic 1650,0 3550,1960 X6,Y9
```

[north.muro](north.muro#L29-L30)

```muro
boundary /B2/arc /B2/spline t:300
  line /partition
```

[north.muro](north.muro#L35-L36)

```muro
boundary /B1/arc /B1/spline t:300
  line /partition
```

[north.muro](north.muro#L8-L12)

```muro
space /B2/cross gallery X6-1800..X6+1800 Y7+5100..Y9-5100 name:Crossing floor:"White stone"
space /B1/cross void X6-1800..X6+1800 Y7+5100..Y9-5100 void:1 name:"Above crossing" ceiling:0
boundary /B2/cross /B1/cross type:void
boundary /B2..B1/arc /B2..B1/cross type:open
boundary /B2..B1/spline /B2..B1/cross type:open
```

![View through the entrance to Gallery 2](figures/opening.jpg)

Each entrance and the crossing have 4,800 mm of clear width. Entry 2
allows an extra 150 mm for half the thickness of the service wall.
The open boundaries leave these passages free of door leaves.

[north.muro](north.muro#L15-L24)

```muro
space /B2/entry1 gallery X4..X4+4800 Y7..Y7+4800 name:"Entry 1" floor:"White stone"
space /B2/entry2 gallery X8-4950..X8 Y7..Y7+2400 name:"Entry 2" floor:"White stone"
boundary /B2/entry1 /B1/arc type:void
boundary /B2/entry2 /B1/spline type:void
boundary /B2/north /B2/entry1 type:open
boundary /B2/north /B2/entry2 type:open
boundary /B2/entry1 /B2/arc type:open
boundary /B2/entry2 /B2/spline type:open
boundary /B2/entry1 /B2/book type:open
boundary /B2/entry2 /B2/service t:300
```

## North gallery frame

![A-207. Section on X6 through the centre girder and lower store](figures/A-207.png)

At the west entrance, a 1,000 mm column stands 500 mm west of X4.
At the east entrance, the same width stands 350 mm east of X8.
Its west face coincides with the inside face of the 300 mm service
wall. Both columns leave the full passage clear.

[structure.muro](structure.muro#L2-L7)

```muro
column 1000 B3..B1 at:X4-500,Y7
column 1200 B3..B1 at:X6,Y7
column 1000 B3..B1 at:X8+350,Y7
column 1000 B3..B1 at:X4-500,Y9-300
column 1200 B3..B1 at:X6,Y9-300
column 1000 B3..B1 at:X8+350,Y9-300
```

The intermediate columns along Y8 stop at the gallery floor.
At Y7 two columns narrow from 800 to 650 mm on the upper levels
without moving their centres.

[structure.muro](structure.muro#L10-L16)

```muro
column 800 B3 x:X4,X5,X6,X7 y:Y8
column 800 B3 at:X8-450,Y8
column 800 B3..B1 at:X5-2300,Y7
  section B2..B1 w:650 d:650
column 800 B3..B1 at:X7-1200,Y7
  section B2..B1 w:650 d:650
beam /north/baseAxis level:B2 from:X6,Y7 to:X6,Y9 w:900 d:1170 top:-80
```

Three girders carry the roof above the galleries. The central girder
runs 14,700 mm along X6, spanning the crossing below. The transverse
beams flank the roof openings.

[structure.muro](structure.muro#L23-L29)

```muro
beam /north/west level:GL from:X4-500,Y7 to:X4-500,Y9-300 w:1000 d:2000
beam /north/spine level:GL from:X6,Y7 to:X6,Y9-300 w:1350 d:2450
beam /north/east level:GL from:X8+350,Y7 to:X8+350,Y9-300 w:900 d:2050
beam /north/bandS level:GL from:X4-500,Y8-3150 to:X6,Y8-3150 w:850 d:1950
beam /north/bandN level:GL from:X4-500,Y8-650 to:X6,Y8-650 w:850 d:1950
beam /north/boxS level:GL from:X6,Y8-2300 to:X8+350,Y8-2300 w:850 d:1950
beam /north/boxN level:GL from:X6,Y9-2050 to:X8+350,Y9-2050 w:850 d:1950
```

[drawings.muro](drawings.muro#L40-L41)

```muro
drawing A-207 A2 "North galleries - Centre girder and foundation"
  section X6 1/50 crop:6800,-14900,31700,1100 hatch:diagonal levels:storeys dims:both details:none
```

## Roof openings and skylights

![A-104. Roof plan with the court and five glazed areas](figures/A-104.png)

The roof edge around the court follows a second set of curves scaled
to 95% of the wall centreline about the same centre. The north roof
has two rectangular openings. Each has its own glass roof.

[roofs.muro](roofs.muro#L2-L14)

```muro
path /rimN X4+7395,Y6-225 cubic 5194.238,2361.017 13615.762,2361.017 X8-7395,Y6-225
path /rimS X4+7395,Y5+225 cubic 5194.238,-2361.017 13615.762,-2361.017 X8-7395,Y5+225
path /rimW X4+7395,Y5+225 cubic 2361.017,5194.238 6188.983,5194.238 X4+7395,Y6-225
path /rimE X8-7395,Y5+225 cubic 2361.017,-5194.238 6188.983,-5194.238 X8-7395,Y6-225
roof /roof/north level:B1 type:flat eave-z:GL t:620
  outline X4-500,Y6-500 X8+500,Y6-500 X8+500,Y9+300 X4-500,Y9+300
  trim S /rimN 0
  hole X4+1500,Y8-2600 X6-1500,Y8-2600 X6-1500,Y8-1100 X4+1500,Y8-1100
  hole X6+2900,Y8-1800 X8-2900,Y8-1800 X8-2900,Y9-2500 X6+2900,Y9-2500
roof /glass/band level:B1 type:flat eave-z:GL-80 t:45
  outline X4+1500,Y8-2600 X6-1500,Y8-2600 X6-1500,Y8-1100 X4+1500,Y8-1100
roof /glass/box level:B1 type:flat eave-z:GL-80 t:45
  outline X6+2900,Y8-1800 X8-2900,Y8-1800 X8-2900,Y9-2500 X6+2900,Y9-2500
```

Four rows of control points define the curved skylight over the
sculpture hall. All perimeter points sit 80 mm below GL. The four
interior heights control the curvature in both directions.

[roofs.muro](roofs.muro#L38-L43)

```muro
roof /glass/vault level:B1 t:65
  tolerance 12
  surface A2+4500,B2+1800,GL-80 A2+10000,B2+1800,GL-80 A4-1300,B2+1800,GL-80 A5-1800,B2+1800,GL-80
  surface A2+4500,B2+5200,GL-80 A2+10000,B2+5200,GL+1800 A4-1300,B2+5200,GL+860 A5-1800,B2+5200,GL-80
  surface A2+4500,B3-5200,GL-80 A2+10000,B3-5200,GL+750 A4-1300,B3-5200,GL+1650 A5-1800,B3-5200,GL-80
  surface A2+4500,B3-1800,GL-80 A2+10000,B3-1800,GL-80 A4-1300,B3-1800,GL-80 A5-1800,B3-1800,GL-80
```

## Sculpture hall, pit and balcony

![A-204. Section across the sculpture hall and skylight](figures/A-204.png)

The local floor drops 450 mm over 5,400 mm to the pit. The B1 void
connects to the hall below. The curved edge of the balcony carries
a 1,200 mm high parapet.

[wing.muro](wing.muro#L11-L20)

```muro
space /B2/sculpt gallery A2..A5 B2..B3 name:"Sculpture hall" floor:Limestone
  area A2+6000..A4+2100 B2+2700..B3-2700 name:Pit floor-z:B2-450 floor:"Black granite"
  area A2+600..A2+6000 B2+5700..B2+8100 name:Incline floor-z:"A2+600,B2 A2+6000,B2-450"
space /B1/overlook void A2..A5 B2..B3 void:1 name:"Above sculpture hall" ceiling:0
boundary /B2/sculpt /B1/overlook type:void
boundary /B2/bridge /B2/sculpt type:open
path /balcony A2,B2 cubic 2850,-350 8400,-3850 A2,B3
boundary /B1/bridge /B1/overlook t:220
  line /balcony
  top B1+1200
```

## Wing columns and stepped foundation

![A-208. Section along A3+1500 through a column and the lowered pit](figures/A-208.png)

The columns on grid line B2 fit between the windows of the room
above. The two roof headers span 13,800 mm between B2 and B3,
outside the ends of the skylight.

[structure.muro](structure.muro#L107-L115)

```muro
column 800 B2..B1 at:A2+400,B2
column 800 B2..B1 at:A2+4700,B2
column 800 B2..B1 at:A3+1500,B2
column 800 B2..B1 at:A5-5500,B2
column 800 B2..B1 at:A2,B3
column 800 B2..B1 at:A3-1100,B3
column 800 B2..B1 at:A4+1100,B3
column 800 B2..B1 at:A5-300,B3
column 800 B2..B1 at:A5-300,B2
```

[structure.muro](structure.muro#L123-L124)

```muro
beam /wing/headWest level:GL from:A2+4000,B2 to:A2+4000,B3 w:800 d:1650
beam /wing/headEast level:GL from:A5-1300,B2 to:A5-1300,B3 w:800 d:1650
```

The foundation follows the underside of the 640 mm floor slab.
At the pit the top of the mat drops another 450 mm. Its thickness
decreases by the same amount, keeping the underside level.

[structure.muro](structure.muro#L138-L143)

```muro
foundation /wing/south level:B2 type:mat top:-640 t:1250
  outline A1-700,B1-700 A5+700,B1-700 A5+700,B2+2700 A2+6000,B2+2700 A2+6000,B3-2700 A1-700,B3-2700
foundation /wing/north level:B2 type:mat top:-640 t:1250
  outline A4+2100,B2+2700 A5+700,B2+2700 A5+700,B4+700 A1-700,B4+700 A1-700,B3-2700 A4+2100,B3-2700
foundation /wing/pit level:B2 type:mat top:-1090 t:800
  outline A2+6000,B2+2700 A4+2100,B2+2700 A4+2100,B3-2700 A2+6000,B3-2700
```

[drawings.muro](drawings.muro#L42-L43)

```muro
drawing A-208 A2 "Sculpture wing - Frame and recessed foundation"
  section A3+1500 1/75 look:right crop:-2100,-11400,35700,1800 hatch:diagonal levels:storeys dims:both details:none
```

## Inclined wall, floor and ceiling

![A-202. Section through Gallery 2, the court and cinema](figures/A-202.png)

Two lines at different elevations define the south wall of the cafe.
The upper line moves 480 mm toward the interior. The wall ends at
the south roof.

[south.muro](south.muro#L32-L36)

```muro
boundary /B1/cafe /out edge:S t:320
  line X4,Y1 X6,Y1 z:B1
  line X4,Y1+480 X6,Y1+480 z:GL
  top /roof/south
  window w:14300 h:2600 sill:180 style:curtain-wall panels:10
```

The cinema seating rises 540 mm across part of the room.
The ceiling rises independently from 2,900 to 3,450 mm above B2.

[south.muro](south.muro#L48-L50)

```muro
space /B2/film gallery X6..X8 Y1..Y3+450 name:Cinema floor:"Isolated floor"
  area X6+3000..X8-3000 Y1+900..Y3-450 name:Seating floor-z:"X6+3000,B2 X7,B2+270 X8-3000,B2+540"
  ceiling X6,B2+2900 X8,B2+3450
```

## Return ramp and stair

![A-206. Sections along the two ramp runs](figures/A-206.png)

Two runs at 1 in 14 connect B3 to B2. The drawing cuts each run
along its length.

[south.muro](south.muro#L2-L4)

```muro
space /B3/ramp ramp X4..X8 Y3+450..Y4-700 ramp:E form:return entry:1800 landing:2400 slope:14 name:"Return ramp"
space /B2/ramp ramp X4..X8 Y3+450..Y4-700 name:"Upper ramp"
boundary /B3/ramp /B2/ramp type:stair
```

[drawings.muro](drawings.muro#L37-L39)

```muro
drawing A-206 A2 "B3 to B2 ramp - Longitudinal sections"
  section Y3+4275 1/75 crop:-4800,-13500,36600,-3750 hatch:diagonal box:0,0,566,177 caption:"North run, rising east"
  section Y3+1725 1/75 crop:-4800,-13500,36600,-3750 hatch:diagonal box:0,184,566,178 caption:"South run, rising west"
```

The main stair has 28 rises of 150 mm per storey. The attachment
places the same tread detail on each step.

[west.muro](west.muro#L16-L20)

```muro
space /B3..B2/mainStair stair X3..X4 Y5..Y6 stair:N form:return entry:2350 landing:2450 riser:150 flights:X3+200..X3+2640,X4-2640..X4-200 name:"Main stair"
  construction waist:200 rail:900 curb:80 post:900 clearance:2100
  attach finish Tread at:step
space /B1/mainStair stair X3..X4 Y5..Y6 name:"Main stair" ceiling:0
stack mainStair B3..B1 type:stair
```

![A-302. Flight section and detail of the third nosing](figures/A-302.png)

The detail reads the going and rise from the step. The tread has
a 34 mm wide recess for a 4 mm rubber strip. A-302 selects the
third step of the lower flight.

[details.muro](details.muro#L77-L87)

```muro
detail Tread joint
  let g host.tread
  let h host.riser
  section part tread stone -12,-30 g-12,-30 g-12,0 52,0 52,-4 18,-4 18,0 -12,0
  section part nosing rubber 18,-4 52,-4 52,0 18,0
  section part face stone -12,-h 0,-h 0,-30 -12,-30
  section part bed mortar 0,-48 g,-48 g,-30 0,-30
  section replace stair 0,-48 g,0
  section dim pitch tread.p8 tread.p3 91
  section dim rise face.p1 tread.p8 90
  section dim widthDim nosing.p4 nosing.p3 42
```

[drawings.muro](drawings.muro#L48-L50)

```muro
drawing A-302 A2 "Main stair - Treads and nosing"
  stair /B2/mainStair 1/5 view:longitudinal flight:F1 crop:200,-8280,1300,-7260 box:0,0,265,362 caption:Treads
  detail Tread 1/2 for:"/B2/mainStair#finish.F1.3" view:section box:274,0,292,362 caption:Nosing
```

## Court window in the curved wall

The jamb points set a 3,000 mm width. The sill and head set a
1,450 mm opening height with a sill 780 mm above the floor.
The binding supplies those dimensions to the building.

[details.muro](details.muro#L2-L12)

```muro
detail CourtWindow
  let width 3000
  let base 780
  let half host.half
  let outer -half-45
  let inside half+18
  plan point L 0,0
  plan point R width,0
  section point S 0,base
  section point H 0,base+1450
  bind opening width:R.x-L.x bottom:S.y top:H.y
```

W1 refers to this detail. The three placements follow the north
curve. A-400 and A-401 show the middle window, N22.

[openings.muro](openings.muro#L8)

```muro
asset W1 window detail:CourtWindow
```

[court.muro](court.muro#L23-L27)

```muro
boundary /B2/north /B2/court t:300 edge:S
  line /north
  window W1 insert:left at:0.19 name:N21
  window W1 insert:left at:0.50 name:N22
  window W1 insert:left at:0.81 name:N23
```

![A-402. Jamb plan and sill section through the curved wall](figures/A-402.png)

The jamb points match the two wall faces. The plan and section each
replace a local portion of the wall with the parts drawn in that view.
A-402 cuts through the building at the same opening.

[details.muro](details.muro#L21-L28)

```muro
  plan point A -280,-half
  plan point B -280,half
  match wall.faces A B
  plan part left substrate A -58,-half -58,half B
  plan part right substrate width+58,-half width+280,-half width+280,half width+58,half
  plan replace wall left.p1 left.p4 right.p2 right.p3
  plan part frameL metal -40,-58 21,-58 21,-53 -35,-53 -35,53 21,53 21,58 -40,58
  plan part frameR metal width+40,-58 width-21,-58 width-21,-53 width+35,-53 width+35,53 width-21,53 width-21,58 width+40,58
```

[details.muro](details.muro#L42-L47)

```muro
  section part lower substrate -half,base-260 half,base-260 half,base-56 -half,base-56
  section part upper substrate -half,H.y+56 half,H.y+56 half,H.y+260 -half,H.y+260
  section replace wall lower.p1 lower.p2 upper.p4 upper.p3
  section part pack support -47,base-56 46,base-56 46,base-35 -47,base-35
  section part shoe metal -58,base-35 58,base-35 58,base-6 29,base-6 29,base+19 25,base+19 25,base-10 54,base-10 54,base-31 -54,base-31 -54,base-10 -25,base-10 -25,base+19 -29,base+19 -29,base-6 -58,base-6
  section part setting rubber -25,base-10 25,base-10 25,base S -25,base
```

## Drawing frame, detail views and schedule

The drawing entry selects the building and imports the A2 frame.
The frame places the sample notice under the title on every sheet.

[drawings.muro](drawings.muro#L1-L5)

```muro
drawing 1.0.0
source ./main.muro
language en
revision B 2026-12-22 "Gallery openings and access routes"
import ./frames.muro
```

[frames.muro](frames.muro#L1-L4)

```muro
drawing 1.0.0
frame A2 594,420
  viewport 14,14 566,362
  line 9,9 585,9 585,411 9,411 9,9
```

[frames.muro](frames.muro#L17-L19)

```muro
  field project 16,403 5.8
  field title 144,399 5.8
  text "This sample building demonstrates what muro can represent. (Generated with Codex)" 144,407 3.2
```

A-402 places a 1:10 plan above a 1:5 section. A-501 groups the openings
by type and prints the front view, dimensions, quantity and levels on
two pages.

[drawings.muro](drawings.muro#L56-L60)

```muro
drawing A-402 A2 "Gallery walk - Window in the curved wall"
  plan B2 1/10 crop:14400,10200,19200,11500 box:0,0,566,157 caption:"Jamb plan"
  section X6 1/5 crop:9875,-8130,12025,-7290 box:0,164,566,198 hatch:diagonal caption:"Sill section"
drawing A-501 A2 "Opening schedule by type"
  schedule typed 1/50 fields:code,kind,front,width,height,sill,qty,levels widths:43,50,138,52,52,54,41,134 rows:5
```
