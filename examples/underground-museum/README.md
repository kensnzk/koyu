# Underground Museum

![Gallery 1 looking through the opening into Gallery 2](figures/gallery.jpg)

The museum occupies three basement levels around a rectangular court.
The floor of the court is 18 m below ground. The upper walks
and the roof opening follow concentric ellipses.
A link on B1 and B2 connects the main building to a sculpture wing
rotated 23°. Visitors enter from the west at B1. Deliveries arrive
from the east at B3.

![Cutaway of the galleries, court and sculpture wing](figures/museum.jpg)

The [building](main.muro) uses muro 2.1.0. The [drawing set](drawings.muro)
uses drawing 1.0.0. The [connection sheets](connections-drawings.muro)
use drawing 1.1.0 for cropped roof and ceiling plans. Each excerpt links to its lines in the complete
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

The last command writes the SVG sheets and a 26-page A2 PDF.
[PDF printing](https://github.com/kensnzk/koyu/blob/main/docs/reference/cli/sheet.md)
requires Chrome or Chromium and Python with PyMuPDF. The model views
are separate renders of the derived solids. The PNG previews below
come from the printed sheets.

## Grids and levels

![A-102. B2 galleries, link and sculpture hall](figures/A-102.png)

The X and Y grids locate the main building. The origin of frame AB
lies 15,600 mm east of X10 and 700 mm south of Y4. The three basement floors are
6,000 mm apart. In `B2..B3` after an A range, B2 is a grid line.
In the path `/B2/sculpt`, B2 is a level.

[main.muro](main.muro#L6-L12)

```muro
grid X -25200 -16800 -8400 0 12000 24000 36000 48000 56400 64800
grid Y -28800 -27700 -18450 -10100 0 14400 25200 36000 48000
frame AB at:X10+15600,Y4-700 angle:23 A:0,8400,20400,32400,40800 B:-14400,0,20400,33600
level B3 -18000 h:4800 slab:550 underground:1
level B2 -12000 h:4950 slab:640 underground:1
level B1 -6000 h:4800 slab:420 underground:1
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
beam /south/windowLower level:B2 from:X1,Y2 to:X10,Y2 w:800 d:1370 top:-80
beam /south/windowMiddle level:B1 from:X1,Y2 to:X10,Y2 w:800 d:1370 top:-80
beam /south/windowUpper level:GL from:X1,Y2 to:X10,Y2 w:800 d:1050
```

At the stair, the north beams move 400 mm past Y6 to clear the
landing. Their west and east ends stay on the same references
at each level.

[structure.muro](structure.muro#L64-L66)

```muro
beam /west/northLower level:B2 from:X1,Y6+400 to:X4+400,Y6+400 w:650 d:1200 top:-80
beam /west/northMiddle level:B1 from:X1,Y6+400 to:X4+400,Y6+400 w:650 d:1200 top:-80
beam /west/northUpper level:GL from:X1,Y6+400 to:X4+400,Y6+400 w:650 d:1250
```

## Entrance, link and delivery lane

![A-101. B1 approach and upper walk](figures/A-101.png)

The approach measures 36,000 by 11,400 mm. The link measures
9,600 mm between wall centrelines.
The link uses two parallel offsets from Y5. Their intersections with
the rotated A1 line define its east end on both floors.

[west.muro](west.muro#L2-L7)

```muro
space /site/cut approach level:B1 X1-36000..X1 Y5+1500..Y6-1500 name:Approach floor:"Exposed aggregate"
boundary /site/cut /site/road edge:W type:open
boundary /site/cut /out edge:N t:420
  top GL
boundary /site/cut /out edge:S t:420
  top GL
```

[wing.muro](wing.muro#L3-L5)

```muro
space /B2..B1/link corridor cell:X10,Y5-3000;A1,Y5-3000;A1,Y5+6600;X10,Y5+6600 name:Link floor:Granite
boundary /B2..B1/east /B2..B1/link type:open
boundary /B2..B1/link /out t:420
```

The bridge beams follow the parallel edges. At the far end, each
column uses the intersection of an A line and a Y line. The explicit
frame rotates the column section to match the wing.

[structure.muro](structure.muro#L95-L102)

```muro
column 750 B3..B1 at:X10-150,Y5-3000
column 750 B3..B1 at:X10-150,Y5+6600
column 750 B2..B1 at:A1+120,Y5-3000 frame:AB
column 750 B2..B1 at:A1+120,Y5+6600 frame:AB
beam /link/baseSouth level:B2 from:X10-150,Y5-3000 to:A1-700,Y5-3000 w:650 d:1750 top:-80
beam /link/baseNorth level:B2 from:X10-150,Y5+6600 to:A1-700,Y5+6600 w:650 d:1750 top:-80
beam /link/south level:B1 from:X10-150,Y5-3000 to:A1+120,Y5-3000 w:650 d:1750 top:-80
beam /link/north level:B1 from:X10-150,Y5+6600 to:A1+120,Y5+6600 w:650 d:1750 top:-80
```

![A-103. B3 delivery lane and apron](figures/A-103.png)

The lane has parallel sides 6,000 mm apart and ends at the oblique
site line NE. Its paving and the 16.8 by 12 m apron share the B3 datum.

[east.muro](east.muro#L49-L54)

```muro
axis NE X10+12700,Y9+15800 X10+69000,Y9+1000
space /site/loading approach level:B3 cell:X10,Y9+4200;NE,Y9+4200;NE,Y9+10200;X10,Y9+10200 outside:1 name:"Delivery lane"
  area cell:X10,Y9+4200;NE,Y9+4200;NE,Y9+10200;X10,Y9+10200 name:Paving floor-z:B3 floor:Concrete
space /site/apron court level:B3 X8..X10 Y9..Y9+12000 outside:1 name:"Loading apron"
  area X8..X10 Y9..Y9+12000 name:Paving floor-z:B3 floor:Concrete
boundary /site/apron /site/loading type:open
```

## Rectangular court and elliptical opening

![Court from the covered edge at B3](figures/court.jpg)

The B3 wall axes sit 4,200 mm inside X4 and X8 and 4,800 mm beyond
Y5 and Y6. They form a 39,600 by 24,000 mm rectangle.
The lowered gravel bed sits 80 mm below the surrounding granite.

[court.muro](court.muro#L8-L12)

```muro
space /B3/court court X4+4200..X8-4200 Y5-4800..Y5+5700 + X4+4200..X8-4200 Y6-5700..Y6+4800 + X4+4200..X6-8400 Y5+5700..Y6-5700 + X6+8400..X8-4200 Y5+5700..Y6-5700 name:Court floor:Granite
space /B3/gravel garden X6-8400..X6+8400 Y5+5700..Y6-5700 name:"Gravel bed" outside:1
  area X6-8400..X6+8400 Y5+5700..Y6-5700 floor-z:B3-80 name:"Gravel base" floor:Gravel
boundary /B3/court /B3/gravel type:open
space /B2..B1/court outside:1 name:"Open court"
```

![A-402. B3 and B2 plans, section at X6 and setting-out dimensions](figures/A-402.png)

Four columns support the projecting corners of the B2 walk.

[structure.muro](structure.muro#L146-L149)

```muro
column 1000 B3 at:X5-2400,Y5-600
column 1000 B3 at:X5-2400,Y6+600
column 1000 B3 at:X7+2400,Y5-600
column 1000 B3 at:X7+2400,Y6+600
```

Four cubic spans approximate an ellipse centred at X6, Y5+7200.
Each `cubic` takes two control points in the local coordinates of
its chord and an endpoint on the grid. The north and south chords
are 25,200 mm long. The east and west chords are 14,400 mm long.
The B2 and B1 wall axes measure 35,638 by 20,365 mm at the extremes.

[court.muro](court.muro#L2-L5)

```muro
path /north X6-12600,Y6 cubic 6958.788,3976.45 18241.212,3976.45 X6+12600,Y6
path /south X6-12600,Y5 cubic 6958.788,-3976.45 18241.212,-3976.45 X6+12600,Y5
path /west X6-12600,Y5 cubic 3976.45,6958.788 10423.55,6958.788 X6-12600,Y6
path /east X6+12600,Y5 cubic 3976.45,-6958.788 10423.55,-6958.788 X6+12600,Y6
```

The north wall changes from straight at B3 to curved at B2.
W1 appears twice beside the court entrance. W5 follows the upper wall.

[court.muro](court.muro#L17-L23)

```muro
boundary /B3/north /B3/court t:300
  door AD
  window W1 insert:left at:0.25 name:N31
  window W1 insert:left at:0.75 name:N32
boundary /B2/north /B2/court t:300 edge:S
  line /north
  window W5 name:N21
```

The opening width follows the wall axis. Each B2 slit runs 9,600 mm
along the curve and rises 540 mm from a sill 2,400 mm above the floor.
The section on A-402 cuts the slits above the plan cut.

[openings.muro](openings.muro#L12-L12)

```muro
asset W5 window w:9600 h:540 sill:2400 style:curtain-wall panels:4
```

## Gallery entrances and curved partition

![A-111. B2 gallery entrances and the passage between galleries](figures/A-111.png)

The shared partition starts with an arc and ends with a cubic curve.
Both floors use the same path. A crossing interrupts the wall between
Y7+7200 and Y9-7200. The crossing is walkable at B2 and open above.

[north.muro](north.muro#L2)

```muro
path /partition X6,Y7 arc X6+1400,Y7+3600 X6,Y7+7200 X6,Y9-7200 cubic 2300,0 5000,3120 X6,Y9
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
space /B2/cross gallery X6-3000..X6+3000 Y7+7200..Y9-7200 name:Crossing floor:"White stone"
space /B1/cross void X6-3000..X6+3000 Y7+7200..Y9-7200 void:1 name:"Above crossing" ceiling:0
boundary /B2/cross /B1/cross type:void
boundary /B2..B1/arc /B2..B1/cross type:open
boundary /B2..B1/spline /B2..B1/cross type:open
```

![View through the entrance to Gallery 2](figures/opening.jpg)

Each entrance and the crossing have 8,400 mm of clear width. Entry 2
allows an extra 150 mm for half the thickness of the service wall.
The open boundaries leave these passages free of door leaves.

[north.muro](north.muro#L15-L24)

```muro
space /B2/entry1 gallery X4..X4+8400 Y7..Y7+8400 name:"Entry 1" floor:"White stone"
space /B2/entry2 gallery X8-8550..X8 Y7..Y7+4200 name:"Entry 2" floor:"White stone"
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
column 800 B3..B1 at:X5-2900,Y7
  section B2..B1 w:650 d:650
column 800 B3..B1 at:X7-1800,Y7
  section B2..B1 w:650 d:650
beam /north/baseAxis level:B2 from:X6,Y7 to:X6,Y9 w:900 d:1620 top:-80
```

Three girders carry the roof above the galleries. The central girder
runs 22,500 mm along X6, spanning the crossing below. The transverse
beams flank the roof openings.

[structure.muro](structure.muro#L23-L29)

```muro
beam /north/west level:GL from:X4-500,Y7 to:X4-500,Y9-300 w:1000 d:2900
beam /north/spine level:GL from:X6,Y7 to:X6,Y9-300 w:1350 d:3500
beam /north/east level:GL from:X8+350,Y7 to:X8+350,Y9-300 w:900 d:2950
beam /north/bandS level:GL from:X4-500,Y8-4700 to:X6,Y8-4700 w:850 d:2700
beam /north/bandN level:GL from:X4-500,Y8-1050 to:X6,Y8-1050 w:850 d:2700
beam /north/boxS level:GL from:X6,Y8-2300 to:X8+350,Y8-2300 w:850 d:2700
beam /north/boxN level:GL from:X6,Y9-2800 to:X8+350,Y9-2800 w:850 d:2700
```

[drawings.muro](drawings.muro#L40-L41)

```muro
drawing A-207 A2 "North galleries - Centre girder and foundation"
  section X6 1/75 crop:9600,-21300,50600,1600 hatch:diagonal levels:storeys dims:both details:none
```

## Roof openings and skylights

![View up from B3 through the upper walks to the roof opening](figures/oculus.jpg)

![A-104. Roof plan with the court and five glazed areas](figures/A-104.png)

The roof opening scales both axes of the wall ellipse by 0.96
about the same centre. Its axes measure 34,213 and 19,550 mm. The north roof has two rectangular openings.
Each has its own glass roof.

[roofs.muro](roofs.muro#L2-L14)

```muro
path /rimN X6-12096,Y6-288 cubic 6680.436,3817.392 17511.564,3817.392 X6+12096,Y6-288
path /rimS X6-12096,Y5+288 cubic 6680.436,-3817.392 17511.564,-3817.392 X6+12096,Y5+288
path /rimW X6-12096,Y5+288 cubic 3817.392,6680.436 10006.608,6680.436 X6-12096,Y6-288
path /rimE X6+12096,Y5+288 cubic 3817.392,-6680.436 10006.608,-6680.436 X6+12096,Y6-288
roof /roof/north level:B1 type:flat eave-z:GL t:620
  outline X4-500,Y6-550 X8+500,Y6-550 X8+500,Y9+300 X4-500,Y9+300
  trim S /rimN 0
  hole X4+1500,Y8-4150 X6-1500,Y8-4150 X6-1500,Y8-1550 X4+1500,Y8-1550
  hole X6+2900,Y8-1800 X8-2900,Y8-1800 X8-2900,Y9-3300 X6+2900,Y9-3300
roof /glass/band level:B1 type:flat eave-z:GL-80 t:45
  outline X4+1500,Y8-4150 X6-1500,Y8-4150 X6-1500,Y8-1550 X4+1500,Y8-1550
roof /glass/box level:B1 type:flat eave-z:GL-80 t:45
  outline X6+2900,Y8-1800 X8-2900,Y8-1800 X8-2900,Y9-3300 X6+2900,Y9-3300
```

Four rows of control points define the curved skylight over the
sculpture hall. All perimeter points sit 80 mm below GL. The four
interior heights control the curvature in both directions.

[roofs.muro](roofs.muro#L38-L43)

```muro
roof /glass/vault level:B1 t:65
  tolerance 12
  surface A2+4500,B2+1800,GL-80 A2+10000,B2+1800,GL-80 A4-1300,B2+1800,GL-80 A5-1800,B2+1800,GL-80
  surface A2+4500,B2+7500,GL-80 A2+10000,B2+7500,GL+3100 A4-1300,B2+7500,GL+860 A5-1800,B2+7500,GL-80
  surface A2+4500,B3-7500,GL-80 A2+10000,B3-7500,GL+750 A4-1300,B3-7500,GL+2700 A5-1800,B3-7500,GL-80
  surface A2+4500,B3-1800,GL-80 A2+10000,B3-1800,GL-80 A4-1300,B3-1800,GL-80 A5-1800,B3-1800,GL-80
```

## Sculpture hall, pit and balcony

![The pit and the curved balcony beneath the skylight](figures/wing.jpg)

![A-204. Section across the sculpture hall and skylight](figures/A-204.png)

The local floor drops 450 mm over 5,400 mm to the pit. The B1 void
connects to the hall below. The curved edge of the balcony carries
a 1,200 mm high parapet.

[wing.muro](wing.muro#L11-L20)

```muro
space /B2/sculpt gallery A2..A5 B2..B3 name:"Sculpture hall" floor:Limestone
  area A2+6000..A4+2100 B2+2700..B3-2700 name:Pit floor-z:B2-450 floor:"Black granite"
  area A2+600..A2+6000 B2+8400..B2+12000 name:Incline floor-z:"A2+600,B2 A2+6000,B2-450"
space /B1/overlook void A2..A5 B2..B3 void:1 name:"Above sculpture hall" ceiling:0
boundary /B2/sculpt /B1/overlook type:void
boundary /B2/bridge /B2/sculpt type:open
path /balcony A2,B2 cubic 4200,-600 13500,-5400 A2,B3
boundary /B1/bridge /B1/overlook t:220
  line /balcony
  top B1+1200
```

## Wing columns and stepped foundation

![A-208. Section along A3+1500 through a column and the lowered pit](figures/A-208.png)

The columns on grid line B2 fit between the windows of the room
above. The two roof headers span 20,400 mm between B2 and B3,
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
beam /wing/headWest level:GL from:A2+4000,B2 to:A2+4000,B3 w:800 d:2400
beam /wing/headEast level:GL from:A5-1300,B2 to:A5-1300,B3 w:800 d:2400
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
  section A3+1500 1/100 look:right crop:-2800,-15600,37600,3600 hatch:diagonal levels:storeys dims:both details:none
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
The ceiling rises independently from 4,400 to 4,950 mm above B2.

[south.muro](south.muro#L48-L50)

```muro
space /B2/film gallery X6..X8 Y1..Y3+450 name:Cinema floor:"Isolated floor"
  area X6+3000..X8-3000 Y1+900..Y3-450 name:Seating floor-z:"X6+3000,B2 X7,B2+270 X8-3000,B2+540"
  ceiling X6,B2+4400 X8,B2+4950
```

## Return ramp and stair

![A-206. Sections along the two ramp runs](figures/A-206.png)

Two runs at 1 in 14 connect B3 to B2. The drawing cuts each run
along its length.

[south.muro](south.muro#L2-L4)

```muro
space /B3/ramp ramp X4..X8 Y3+450..Y4-700 ramp:E form:return entry:2700 landing:3300 slope:14 name:"Return ramp"
space /B2/ramp ramp X4..X8 Y3+450..Y4-700 name:"Upper ramp"
boundary /B3/ramp /B2/ramp type:stair
```

[drawings.muro](drawings.muro#L37-L39)

```muro
drawing A-206 A2 "B3 to B2 ramp - Longitudinal sections"
  section Y3+5850 1/100 crop:-4400,-19500,50600,-4200 hatch:diagonal box:0,0,566,177 caption:"North run, rising east"
  section Y3+2250 1/100 crop:-4400,-19500,50600,-4200 hatch:diagonal box:0,184,566,178 caption:"South run, rising west"
```

The main stair has 40 rises of 150 mm per storey. The attachment
places the same tread detail on each step.

[west.muro](west.muro#L18-L22)

```muro
space /B3..B2/mainStair stair X3..X4 Y5..Y6 stair:N form:return entry:4150 landing:4170 riser:150 flights:X3+200..X3+3840,X4-3840..X4-200 name:"Main stair"
  construction waist:200 rail:900 curb:80 post:900 clearance:2100
  attach finish Tread at:step
space /B1/mainStair stair X3..X4 Y5..Y6 name:"Main stair" ceiling:0
stack mainStair B3..B1 type:stair
```

![A-302. Flight section and detail of the third nosing](figures/A-302.png)

The detail reads the going and rise from the step. The tread has
a 34 mm wide recess for a 4 mm rubber strip. A-302 selects the
third step of the lower flight.

[details.muro](details.muro#L162-L172)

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
  stair /B2/mainStair 1/5 view:longitudinal flight:F1 crop:200,-11880,1300,-10860 box:0,0,265,362 caption:Treads
  detail Tread 1/2 for:"/B2/mainStair#finish.F1.3" view:section box:274,0,292,362 caption:Nosing
```

## Court windows and frame details

The two flat windows at B3 use the same detail. Its binding supplies
the opening width, sill and head. A-400 and A-401 show N31.

[openings.muro](openings.muro#L8-L8)

```muro
asset W1 window w:4200 sill:450 detail:CourtWindow
```

[details.muro](details.muro#L3-L13)

```muro
detail CourtWindow
  let width host.width
  let base host.sill
  let half host.half
  let outer -half-45
  let inside half+40
  plan point L 0,0
  plan point R width,0
  section point S 0,base
  section point H 0,base+3350
  bind opening width:R.x-L.x bottom:S.y top:H.y
```

![A-403. Head, sill and west jamb at the north walk](figures/A-403.png)

### Shared sections on W1

[sash/profiles.muro](sash/profiles.muro) defines the glazing bead
and inner rail once. The files under [sash](sash/) print W1-01
independently of the building. The opening detail imports the profiles
and uses its four bound points to place each section. The two jambs
read the same profile in opposite directions.

[details.muro](details.muro#L40-L43)

```muro
  use railL InnerRail profile at:L
  use railR InnerRail profile at:R
  use stopL GlazingBead profile at:L
  use stopR GlazingBead profile at:R
```

At the sill and head, the same sections face into the opening.
The flashing, setting block and other surrounding parts stay in
the window definition. [A-404](cuts.muro) cuts N31 at 1200 mm above B3
and at X5+2100 through the centre of the window. Both sheets print at
full scale.

```sh
koyu check sash/main.muro --strict
koyu sheet sash/drawings.muro -o out
koyu sheet cuts.muro -o out
```

Changing the first `let t 3` in GlazingBead updates W1-01, both jambs
and the head and sill at N31 and N32. The profile dimensions stay on
W1-01. The sheet leaders in cuts.muro have fixed paper coordinates.

### Glass, wall and drainage

Each pane has one section profile. Its plan spans the opening width supplied by W1. The two panes have the same front outline. The edge
seal and spacer close the 16 mm cavity between the 8 mm panes.

[details.muro](details.muro#L16-L19)

```muro
  part paneA glass
    section -16,base -8,base -8,H.y -16,H.y
  part paneB glass
    section 8,base 16,base 16,H.y 8,H.y
```

The plan replacement ends at the outside edges of the two concrete
jambs. Each recess receives an anchor. The wall faces set the depth.

[details.muro](details.muro#L30-L35)

```muro
  plan point A -280,-half
  plan point B -280,half
  match wall.faces A B
  plan part left substrate A -90,-half -90,29 -160,29 -160,37 -90,37 -90,half B
  plan part right substrate width+90,-half width+280,-half width+280,half width+90,half width+90,37 width+160,37 width+160,29 width+90,29
  plan replace wall left.p1 left.p8 right.p2 right.p3
```

The section replacement spans the head and sill. The head clip fixes
the frame to the concrete. A folded lining returns over the plywood
and stops 10 mm short of the plaster.

[details.muro](details.muro#L85-L87)

```muro
  section part lower substrate -half,base-260 half,base-260 half,base-90 -half,base-90
  section part upper substrate -half,H.y+90 29,H.y+90 29,H.y+160 37,H.y+160 37,H.y+90 half,H.y+90 half,H.y+260 -half,H.y+260
  section replace wall lower.p1 lower.p2 upper.p8 upper.p7
```

[details.muro](details.muro#L125-L126)

```muro
  section part clipH steel 37,H.y+90 37,H.y+84 46,H.y+84 46,H.y+60 52,H.y+60 52,H.y+90
  section part pinH steel 29,H.y+160 29,H.y+84 25,H.y+84 25,H.y+77 41,H.y+77 41,H.y+84 37,H.y+84 37,H.y+160
```

[details.muro](details.muro#L135-L141)

```muro
  section part plyH plywood 63,H.y+44 inside-2,H.y+44 inside-2,H.y+56 63,H.y+56
  section part revealH metal 61,H.y+56 61,H.y+42 inside,H.y+42 inside,H.y+66 inside-9,H.y+66 inside-9,H.y+64 inside-2,H.y+64 inside-2,H.y+44 63,H.y+44 63,H.y+56

  section dim height S H -925
  section dim thickness lower.p1 lower.p2 -68
  section dim overhang drip.p3 -half,base-56 -100
  section dim recess finishH.p2 revealH.p4 115
```

The setting block supports the sealed unit. The outer profile leaves
an 8 mm drainage slot above the sloping flashing. The folded edge
projects 45 mm past the wall.

[details.muro](details.muro#L90-L92)

```muro
  section part shoe metal -60,base-60 -24,base-60 -24,base-17 -27,base-17 -27,base-57 -57,base-57 -57,base-21 -60,base-21
  section part channel metal -60,base-21 -27,base-17 -27,base-14 -60,base-18
  section part nose metal -60,base-10 -24,base-6 -24,base+20 -60,base+20 -60,base+17 -27,base+17 -27,base-3 -57,base-6 -60,base-6
```

[details.muro](details.muro#L97-L98)

```muro
  section part bridgeS polyamide -24,base-22 24,base-22 24,base-17 -24,base-17
  section part setting rubber -19,base-17 19,base-17 19,base -19,base
```

[details.muro](details.muro#L104-L106)

```muro
  section part cleat steel -half+5.2,base-87 -half+10.2,base-87 -half+10.2,base-52 -half-16.4,base-55 -half-16.4,base-60 -half+5.2,base-57
  section part drip metal -62,base-29 -62,base-41 outer,base-56 outer,base-91 outer+12,base-91 outer+12,base-89 outer+2,base-89 outer+2,base-58 -60,base-43 -60,base-29
  section line damp membrane -half-3,base-260 -half-3,base-87 -58,base-87 -58,base-61
```

The detailed parts appear in the drawings. The 3D view uses the
opening and frame solids derived from the building.

## Connections in the building sections

The [connection definitions](connections.muro) are imported by the building.
The [connection sheets](connections-drawings.muro) use the same building
as the general set. Each sheet pairs a dimensioned section on the left
with the actual building cut above its plan on the right. A-610C uses
the floor plan coordinates for the reflected ceiling. A-610R shows both
openings in the roof.

```sh
koyu sheet examples/underground-museum/connections-drawings.muro --check
koyu sheet examples/underground-museum/connections-drawings.muro --pdf connections.pdf
```

| Sheet | Placement | Section grid | Plan view | Placement basis |
| --- | --- | --- | --- | --- |
| A-601 | `light` · Rooflight curb and glass edge | `Y8-3000` | B1 roof | Contact · West edge of the rooflight band, 150 mm along the joint |
| A-602 | `rim` · Court opening - Roof edge | `X6` | B1 roof | Element · Midpoint of the court curve, 25 mm left of the tangent |
| A-603 | `gravel` · Court paving - Gravel stop | `Y5+7200` | B3 plan | Contact · West edge of the gravel bed shared with the court |
| A-604 | `lobby` · Entry - Suspended ceiling step | `X1+2200` | B1 ceiling | Element · Lowered ceiling region inside the entrance |
| A-605 | `fold` · Print gallery - Inclined ceiling | `Y3+4950` | B1 ceiling | Element · Inclined ceiling of the print gallery |
| A-606 | `ramp` · Ramp - Movement joint | `Y3+5850` | B3 plan | Element · Ramp surface at the joint |
| A-607 | `walk` · Upper walk - Edge of void | `X6` | B2 plan | Element · Midpoint of the walk curve, 178 mm left of the tangent |
| A-608 | `support` · North girder - Column connection | `X6` | B2 plan | Contact · Column centre plus 800 mm along the north girder |
| A-609 | `raft` · Mat foundation - Waterproofing | `X6` | B3 plan | Grid · Fixed cut at X6 and Y7+1800 through the main mat |
| A-610 | `link` · Link - Junction of the two grids | `Y5+1800` | B1 plan | Contact · Shared floor edge at the rotated wing |
| A-611 | `reading` · Library - Raised reading floor | `X2+4200` | B1 plan | Element · Edge of the raised reading area |
| A-612 | `base` · Column base - Stone lining | `X6` | B3 plan | Element · Column centre and width axis |
| A-613 | `desk` · Reception - Fixed counter | `X2+3500` | B1 plan | Element · Centre and rotation of the fixed counter |
| A-614 | `slot` · West approach - Drainage slot | `Y5+7200` | B1 plan | Grid · Two grid points on the west approach |
| A-615 | `stairlight` · Main stair rooflight | `Y5+7200` | B1 roof | Contact · West edge shared by the roof and stair glazing |
| A-616 | `pit` · Sculpture hall recessed mat | `A3` | B2 plan | Element · First edge of the rotated mat |

The [placement basis](../../docs/reference/muro/detail.md#host-coordinates)
controls which edits move each profile. The beam starts at Y7, but the
bearing follows the column at Y8. Moving the beam start along the axis
does not change the distance from the column.

[connections.muro](connections.muro#L157)

```muro
attach support Bearing on:/north/baseAxis at:B3/X6/Y8 offset:800,0 angle:270 span:800
```

The link follows the line where the two floors meet.
Its angle comes from the shared edge.

[connections.muro](connections.muro#L196)

```muro
attach link LinkJoint on:/B1/link at:/B1/bridge span:1600
```

The two foundation details reuse the same section. The main mat uses a
fixed grid position. The pit follows its own rotated outline.

[connections.muro](connections.muro#L175-L177)

```muro
attach raft Raft on:/main/east at:X6,Y7+1800 span:900

attach pit Raft on:/wing/pit at:6000,2300,0 span:900
```

For the reception counter, `area:Reception` supplies the footprint.
The profile supplies the heights. The column base uses the depth of
the column at X6/Y8. The reading floor selects the raised surface
explicitly. The slot takes its length and axis from two grid points on the approach.
The span controls which building cuts include a profile. A plan line
describes a separate seam or outline. The inserts do not add solids.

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

A-402 places the two plans and section together. The axis lengths
and setbacks are written values. Update them when the geometry changes.
The leaders use paper coordinates and depend on the scale and crop.

[drawings.muro](drawings.muro#L56-L63)

```muro
drawing A-402 A2 "Court - Wall and roof setting out"
  plan B3 1/200 crop:-1800,-11200,49800,25600 box:0,0,276,208 caption:"Court floor / B3"
  plan B2 1/200 crop:-1800,-11200,49800,25600 box:290,0,276,208 caption:"Gallery walk / B2"
  section X6 1/200 crop:-12400,-21400,26800,4600 box:0,213,276,149 caption:"Section at X6"
  note "39600 east to west" 122,62 110,75 3.5
  note "24000 north to south" 53,138 68,148 3.5
  note "25200 chord" 505,86 516,60 3.5
  note "X6 / Y5 + 7200" 442,122 455,103 3.5
```

A-403 cuts through N31 at X5+2100. Its plan and both section crops
use the same scale. A-501 groups the openings by type.

[drawings.muro](drawings.muro#L82-L86)

```muro
drawing A-403 A2 "W1 court window - Fixings and drainage at N31"
  section X5+2100 1/2 crop:18936,-14330,19466,-14030 box:0,0,280,177 caption:"Head section"
  section X5+2100 1/2 crop:18936,-17730,19466,-17430 box:0,185,280,177 caption:"Sill section"
  plan B3 1/2 crop:11750,18920,12260,19480 box:288,0,278,362 caption:"West jamb in plan"
  note "Head flashing" 66.5,86 53,63 3.4
```

[drawings.muro](drawings.muro#L105-L106)

```muro
drawing A-501 A2 "Opening schedule by type"
  schedule typed 1/100 fields:code,kind,front,width,height,sill,qty,levels widths:43,50,138,52,52,54,41,134 rows:5
```
