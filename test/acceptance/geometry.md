# Geometry, quantities and vertical circulation

Lengths and elevations use millimetres. A test title contains the IDs of the observations it makes. The first file owns the observation. Other suites cover related cases. The portable inputs `contract-geometry-bicubic` and `contract-geometry-taper` carry independent Form expectations.

## Grids, measured paths and walls

| ID | Required result | Source in docs | Test files |
| --- | --- | --- | --- |
| G01 | On the rotated AB frame a 6000 by 4000 range and an equivalent cell on the next level each measure 24 m² before the curved transfer. On the primary grid Y3 at X = 7000 rises to 5200 from a 4000 intercept at X = 1000. | reference/muro/grid.md | geometry-contract, grid-surfaces, frame-ranges |
| G02 | The triangular area on X ≥ Y covers 8 m² of a 4 m square. Its parallel-axis crest is 200 high at X + Y = 4000. The circular area uses the 3000 chord and 500 sagitta. | reference/muro/area.md | geometry-contract, axis-areas |
| G03 | The named cubic with local controls (1000,800) and (5000,800) gives the same shape after reversing both chord direction and local basis. The midpoint remains 600 left of the forward chord. | reference/muro/paths.md | geometry-contract, paths, surfaces |
| G04 | On a 6000 chord through its midpoint displaced by 1800, the arc radius is 3400 and the station length is 6800 times asin(3000/3400). | reference/muro/paths.md | geometry-contract, paths, geometry-review |
| G05 | Nonuniform cubic speed transfers 2.64 m² from back to hall on each level, leaving 21.36 and 26.64 m². Moving both control abscissas to thirds gives a 2.40 m² transfer. | reference/form/regions.md | geometry-contract, curved-measurements, grid-surfaces |
| G06 | The 24 m² room plus circular segment retains the integral 31.6944988463 m² in Form. The room query rounds to 31.69 m². Moving a jamb leaves both unchanged. | reference/form/regions.md | geometry-contract, curved-measurements |
| G07 | A reversing endpoint tangent produces GEO03. Canonical data retains the path and both dependent room area queries and derivation fail with the path identity. | reference/muro/paths.md | geometry-contract, curved-measurements |
| G08 | A 6500 window fits the arc with start gap 500, using stations 500 to 7000. Moving its start to 852 exceeds the arc and reports OPN08. | reference/muro/paths.md | geometry-contract, paths |
| G09 | A shared cubic displaced by −300 over a 4200 rise meets the folded floor at local B = 4600 − 300 × 300 / 4200 on the A2 section. Wall and segment specifications retain their own names, fire ratings and sound ratings. | reference/muro/paths.md | geometry-contract, grid-surfaces, shaped-combinations |
| G10 | Written bottom and top levels on the south wall limit the material to elevations 100 through 3000 despite a 3300 storey pitch. | reference/muro/paths.md | geometry-contract, geometry-review |
| G11 | Between stations (0,0), (1500,−300) and (3300,60) in height and displacement, the 200 wall faces stay 100 either side of the interpolated centre. | reference/muro/paths.md | geometry-contract, geometry-review, shaped-combinations |
| G12 | The concentric arc faces are at radii 3300 and 3500. Opening and specification intervals use the same measured stations and the specification adds no material. | reference/muro/boundary.md | geometry-contract, shaped-combinations, paths |
| G13 | Both perpendicular returns meet both faces of the south wall at the 1500 bend. Their shared vertices have Y = −400 and −200. | reference/muro/paths.md | geometry-contract, wall-join, geometry-review |
| G14 | A vertical section through the bent wall keeps the window frame between 700 and 2100, including the 1500 intermediate station. | reference/muro/paths.md | geometry-contract, shaped-combinations |
| G15 | Each glass edge follows the wall across the bend at a 16 offset from the interpolated axis, giving a 32 pane thickness in section. | reference/form/section.md | geometry-contract, geometry-integrity |

## Floor levels, voids and solids

| ID | Required result | Source in docs | Test files |
| --- | --- | --- | --- |
| G16 | With three plane anchors at 0, 300 and 80 the fourth corner is 380. Changing the third to 120 raises the fourth to 420. The slab underside remains at −150. | reference/muro/paths.md | geometry-contract, surfaces, geometry-review |
| G17 | At X = 3000 and Y = 2000 the quoted drop gives a ceiling underside of 2375 and the independent room plane sets the board top to 2830. At level −6800, a 2500 ceiling offset gives −4300. Disabling the ceiling preserves the roof. | reference/muro/paths.md | geometry-contract, surfaces |
| G18 | The circular drop at 2300 and triangular ramp coexist on their common footprint. Changing both assignments to the floor is rejected. | reference/muro/area.md | geometry-contract, axis-areas, paths |
| G19 | A plan at 200 cuts the plane x/10 + dy × y/4000 into a trapezoid. The visible area is 6.4 m² at dy = 80 and 5.6 m² at dy = 120. | reference/muro/area.md | geometry-contract, geometry-review |
| G20 | Lowering a 6 m² area by 1600 from level 4600 moves the slab to 2830–3000. The adjacent 6 m² stays at 4430–4600. A basement range from −6800 at pitch 3400 retains its second datum −3400 and underground flag. | reference/muro/area.md | geometry-contract, surfaces |
| G21 | The lower board at 2800–2830 may touch the slab at 2830. A further 1 mm of depression reports HGT01 with 1 mm intrusion. The west board stays at 3670–3700. | reference/diagnostics/hgt.md | geometry-contract, surfaces, geometry-review |
| G22 | A 1500 by 4000 exterior platform at 55300 + 1100 creates only 6 m² of elevated floor. The remaining yard has no slab, ceiling or enclosed volume. | reference/muro/area.md | geometry-contract, surfaces |
| G23 | A semi-outdoor floor has 4 m² at 55500 and 8 m² at 55300 without a height declaration, ceiling or enclosed volume. A separate 850 air guard creates a semi-outdoor space with no ceiling or roof. | reference/muro/area.md | geometry-contract, surfaces |
| G24 | A bounded 400-to-10 fall spans 4000 by 2000. Its midpoint is 13005, the cut 205 above datum includes 28 m² and the flat and shed roofs retain their original faces. | reference/muro/paths.md | geometry-contract, surfaces |
| G25 | At each of three levels the gallery joins both wings along 4000 seams. Its projection is 12 × (1 + cos 24°) − 8 × sin 24° m². | reference/muro/grid.md | geometry-contract, joined-storeys |
| G26 | The cubic boundary gives the east room 71.68 m² and leaves the 24.32 m² opening on both plans within 0.005 m² of the integral. The void contributes zero floor area and receives no floor. | reference/muro/paths.md | geometry-contract, joined-storeys, shaped-combinations |
| G27 | The 3000 by 2000 upper void removes only 6 m² of the curved room ceiling. The rest follows the arc to within 0.5 mm of projected area error per millimetre of arc. | reference/muro/paths.md | geometry-contract, joined-storeys, geometry-review |
| G28 | Without an upper room height or higher datum, a void at 3300 carries only a 6 m² inferred roof slab from 3300 to 3500. | reference/muro/level.md | geometry-contract, geometry-review |
| G29 | Fitting the curved wall preserves the 6000 by 400 beam with underside at 800 and rotates the pad centre by 30° from (1000,1000) while preserving its 0.384 m³ volume. The A2/B2 column shares one axis through 400 by 500 and 300 by 350 sections. A 400 by 600 column with a mean fitted height of 3250 has a volume of 0.78 m³. | reference/muro/members.md | geometry-contract, structural-members, shaped-combinations |
| G30 | All floor solids in the scene retain individual upper vertex heights, constant underside −150 and total projection 12 m². The transverse section agrees at both tested slopes. | reference/form/bodies.md | geometry-contract, geometry-integrity, shaped-combinations |

## Roofs

| ID | Required result | Source in docs | Test files |
| --- | --- | --- | --- |
| G31 | The 3 m square bicubic patch has top 3400 + 1200u(1−u) + 600v(1−v), centre 3850, vertical thickness 180 and projection 9 m². Its default grid has 24 by 24 cells with two triangles per cell. A separate surveyed 1 in 10 face and shed both peak at 3700. A centred gable of the same pitch peaks at 3550. | reference/muro/roof.md | geometry-contract, conformance, surfaces |
| G32 | A vertical tolerance of 4 selects 12 intervals per axis with bound 3.125. Tolerance 1 selects 24 with bound 0.78125. Every triangle vertex lies on the specified surface. | reference/muro/roof.md | geometry-contract, surfaces |
| G33 | The lining follows the underside 3670 at centre. Its 100 gap and 30 board give top 3570 and bottom 3540 across the 2600 by 2600 room at the peak. | reference/muro/roof.md | geometry-contract, joined-storeys |
| G34 | Trimming the west eave 100 towards +X yields a 2900 by 3000 projection before subtracting a 1 m² hole. Reversing the trim path preserves the 7.7 m² net area. | reference/muro/roof.md | geometry-contract, joined-storeys |
| G35 | The 1 m² hole cuts the shell and following ceiling. The lining covers 5.76 m² and no inferred slab fills the aperture. | reference/muro/roof.md | geometry-contract, joined-storeys |
| G36 | A 1500 by 3000 partial roof leaves a 1300 by 2600 exposed strip of room under an inferred slab. | reference/muro/roof.md | geometry-contract, joined-storeys |
| G37 | Two touching 200 thick roofs count 18 m² in total. Either declaration order sets the wall heads to 3200 and lining underside to 3070. A 1 mm material overlap fails with GEO03. The fitted shed roof cut at 3250 to 3450 shows the background up to 3900 looking uphill and down to 2800 looking downhill. | reference/muro/roof.md | geometry-contract, geometry-review, joined-storeys |
| G38 | A returning 45° branch over a 9 m square retains 81 m² of projection and 81 + 27√2 m² of surface. | reference/muro/roof.md | geometry-contract, surfaces |
| G39 | For thickness t of 120 or 200, the two branches cut 9000 × 2t mm² two metres from the fold. At distance t/2 their union cuts 9000 × 1.5t mm². | reference/muro/roof.md | geometry-contract, surfaces |

## Stairs

| ID | Required result | Source in docs | Test files |
| --- | --- | --- | --- |
| G40 | A directional return with rise 3400 needs no construction rows. It has 19 risers, a 1500 landing, a 300 first going and no optional stair components. A straight stair, ramp and escalator each reserve 800 at both ends of a 6000 run. The lift has zero horizontal travel. | reference/form/vertical-runs.md | geometry-contract, runs, stair-construction, shaped-combinations |
| G41 | Moving the upper arrival from 1500 to 1800 changes only the second flight start in plan. Its eight goings shrink from 337.5 to 300. | reference/muro/vertical-circulation.md | geometry-contract, stair-arrival |
| G42 | Upper floor projection increases from 6 to 6.6 m² after the arrival edit. The 2000 by 70 guard remains on the upper floor between 3400 and 4500. On stacked named routes a cut at 850 covers five incoming treads and a cut at 1700 also covers the incoming landing. | reference/form/vertical-runs.md | geometry-contract, stair-arrival, stair-construction |
| G43 | Two ten-riser flights around a square landing remove 7.92 m² of upper floor. At landing 1670 the rises are 167 and 173. Omitting that level gives 170 throughout. The compact development joins both flights with a horizontal break at the landing height. | reference/muro/vertical-circulation.md | geometry-contract, stair-construction, conformance |
| G44 | A 200 waist starts at −200 and ends the first tread at −33 or −30 according to the landing elevation. The last tread stops exactly one rise below 3400. Curb and rail follow the nosings at offsets 60 and 900. The first post measures 30 by 30. A separate 180 waist keeps that thickness in all four directions on both world and rotated grids. | reference/form/vertical-runs.md | geometry-contract, stair-construction |
| G45 | The beam above the first tread may leave the requested 2100 clearance. Reducing it to 2099 reports GEO03 and identifies the overhead beam. | reference/form/vertical-runs.md | geometry-contract, stair-construction |
| G46 | A straight flight widening from 1000 to 1600 over 3600 removes 4.68 m². Reducing the exit width to 1300 removes 4.14 m². | reference/muro/vertical-circulation.md | geometry-contract, stair-construction, conformance |
| G47 | The cubic x = 1000 + 3600t, y = 2000 + 1800t(1−t) divides its integrated length into 12 equal goings. Midpoint edge coordinates are (2800,3100) and (2800,1800). | reference/muro/vertical-circulation.md | geometry-contract, stair-construction |
| G48 | A 450° spiral of radius 900 has 24 goings of 18.75°. At riser 4 the radial distances are 350 and 1450. Minimum width over the flight is 950. | reference/muro/vertical-circulation.md | geometry-contract, stair-construction |
| G49 | With slab underside 3780 and tread 11 at 1760, clearance 2020 starts the opening at tread 12. Clearance 2021 moves it to tread 11. | reference/form/vertical-runs.md | geometry-contract, stair-construction |
| G50 | The twelve nosings and exit receive their own widths at 300 intervals. Width increases by 50 or 25 per station, and attachment elevations rise by 200. | reference/muro/detail.md | geometry-contract, stair-construction |
| G51 | Changing the final width from 1600 to 1300 preserves the first 1000 station. Both semantic differences identify the complete stair before and after. Derivation leaves canonical bytes unchanged. | reference/muro/vertical-circulation.md | geometry-contract, stair-construction |
| G52 | A flight from landing 1670 to a local finished floor at 3750 must have ten 208 rises and a last tread at 3542. The last rise must meet the actual slab at the exit. | reference/muro/vertical-circulation.md | arrival-contract |

## Other arrival floors

| ID | Required result | Source in docs | Test files |
| --- | --- | --- | --- |
| G53 | A ramp with two 800 by 4000 boarding bands leaves 6.4 m² of upper floor. A three-lane escalator with a 400 by 4400 side remainder leaves 8.16 m². Making an unchanged wall top explicit must preserve both results on fitted and ordinary storeys. | reference/form/vertical-runs.md | arrival-contract |
| G54 | From 100 to 3700 two ten-riser flights meet a specified landing at 1670 or an automatic one at 1900. Both sets of treads and the last riser in section agree. | reference/form/vertical-runs.md | flight-arrivals |
| G55 | Only the floor beyond the end controls the arrival. The uphill strip starts at 3550, a drop gives 3300 and the unmodified floor restores 3400. | reference/form/vertical-runs.md | flight-arrivals |
| G56 | In world and rotated frames, two return stairs across three levels have independent finishes. The first has 20 rises of 180 and the second has 18 rises. The top guard spans 6880 to 7980. | reference/form/vertical-runs.md | flight-arrivals |
| G57 | A split end or a nonpositive rise cannot determine one flight. Reject a split named flight and diagnose an invalid directional run as RUN05. | reference/muro/vertical-circulation.md | flight-arrivals |
| G58 | A turning ramp, three escalator lanes and a straight stair rise 3600 from 200 to 3800. Only connected runs cut the upper floor on ordinary and fitted storeys in solids and section. | reference/form/vertical-runs.md | flight-arrivals |
| G59 | A 200 finish at the spiral exit gives 25 rises of 168 and leaves the underside at 3780. Step 10 retains 2100 clearance so the opening begins at step 11. | reference/form/vertical-runs.md | flight-arrivals |
| G60 | A return ramp leaves 7.70 m², the twin ramp 18.48 m² and the two-lane escalator halls 14.88 m² each. Only the intersection with connected upper rooms is removed. | reference/form/vertical-runs.md | flight-arrivals |
| G61 | A 900 radius spiral with width 1640 leaves 10 inside a 70 guard. At 1660 the guard collapses and gives GEO03. With 21 risers and clearance 3000 the opening removes the exit and must fail. | reference/form/vertical-runs.md | flight-arrivals |
| G62 | A slab intruding into a stair opening fails the audit. An internal type error propagates. A stepped lower floor retains 34 m² at 0 and 2 m² at 100. A missing upper room ceiling is reported. | reference/form/vertical-runs.md | flight-arrivals |
| G63 | A floor falling from +400 to +10 below the linked void preserves both roofs and the overhead opening. No slab covers the void. | reference/form/regions.md | surfaces | a floor profile below a linked void |
| G64 | On both wall inclinations the 20 column at 130 from the baseline crosses the door between samples. The column at 600 is clear. | reference/cli/sheet.md | audit-review | a short penetration between fixed samples |
