# Local drawings, connections and opening types

Lengths and elevations are in millimetres. The portable inputs are
`contract-detail-projections` and `contract-detail-stair`. Their expected
values follow from the written dimensions. The TypeScript tests also compare
canonical records, model differences, bodies, plan cuts and section cuts.
The host tests compare the exercised reads, bindings and replacement views
with the dictionary.

| ID | Required result | Source in docs | Test files | Existing test |
| --- | --- | --- | --- | --- |
| D01 | A decomposed accent in the detail name and a different order of binding fields give the same NFC key, canonical rows and placement, with an empty difference. A joint keeps its joint flag. | reference/muro/detail.md | detail-contract, detail | - |
| D02 | Adding the 1400 span to station 40 gives R at 1440. Adding 1550 to the 650 sill gives H at 2200. | reference/muro/detail.md | detail-contract, conformance | - |
| D03 | The elevation line starts at (40,650), follows the radius 100 semicircle through (140,750), then a cubic to (500,700). The cubic end is vertex 3. | reference/muro/detail.md | detail-contract, conformance | - |
| D04 | The plan dimension measures 40 to 1440 at offset −120. The Glass note points from the section vertex (23,2200) to (240,2290). The elevation dimension reaches vertex 3 at offset 75. | reference/muro/detail.md | detail-contract, conformance | - |
| D05 | Pane uses glass in all projections. Plan and section share depth 15 to 23, plan and elevation share stations 40 to 1440, and section and elevation share heights 650 to 2200. A 1 mm mismatch fails. | reference/muro/detail.md | detail-contract, coordination | - |
| D06 | Plan and section points bind a 1400 by 1550 window centred at 2400. With level 100 its limits are 750 and 2300. An elevation alone can supply the same dimensions on a type at level 120, giving 770 and 2320. | reference/muro/detail.md | detail-contract, conformance, coordination | - |
| D07 | A room bound to the 2600 underside on level 100 gets a ceiling slab from 2700 to 2730. | reference/muro/detail.md | detail-contract, detail, detail-instances | - |
| D08 | A face match at station −80 resolves both sides of the 220 and 300 walls at ±110 and ±150 respectively. | reference/muro/detail.md | detail-contract, detail-instances | - |
| D09 | A winning window type supplies width 1400, centre 1100, sill 700 and head 2200. The explicit 1200 width and midpoint keep centre 2100. A type can also supply a detail, operation, panel count and carried attributes. | reference/muro/asset.md | detail-contract, opening-assets | - |
| D10 | Editing sill 650 to 750 moves the 1000 high window head from 1650 to 1750. Both differences name the sill. The 1.9 input carries 650 and keeps the 2000 lintel. | reference/muro/window.md | detail-contract, coordination | - |
| D11 | A south door edits swing a to b. Both canonical records and both differences keep the side. The east hinge stays at (2550,0) and the leaf end moves from y 900 in the room to −900 outside. | reference/muro/door.md | detail-contract, opening-operations | - |
| D12 | The right jamb seen from inside is west on a south door. A start gap of 400 places the hinge at 400 and the opposite jamb at 1300. Both differences identify the position edit. | reference/muro/door.md | detail-contract, coordination | - |
| D13 | Each listed style gives its own plan symbols. Double hinged doors give two arcs, bypass doors keep panels within the opening and a 1400 curtain wall with four panels has mullions at 1750, 2100 and 2450. | reference/muro/door.md | detail-contract, opening-styles | - |
| D14 | The opening scope drops the final ceiling group including point T. Both retains T and Finish at 2570 under a 2600 room top. | reference/muro/detail.md | detail-contract, detail-instances | - |
| D15 | Adding insert:right on Two appears in canonical data and in both differences. The north cut removes the leaf and wall from 610 to 2190 across 3490 to 3710. The south insertion and all solid bodies stay unchanged. | reference/muro/detail.md | detail-contract, detail-instances | - |
| D16 | Plan replacement removes the wall between stations 2200 and 3800. The glass inside it spans 2400 to 3600 and transverse 0 to 8. | reference/muro/detail.md | detail-contract, coordination, replacement-integrity | - |
| D17 | A targeted section replacement leaves only z 2400 to 4000 of the selected wall. A partial crossing preserves the ordinary cut. | reference/form/section.md | detail-contract, replacement-integrity | - |
| D18 | The floor cut retains intervals 0 to 100 and 600 to 5000. The ceiling cut retains 0 to 100 and 680 to 5000. | reference/form/section.md | detail-contract, coordination | - |
| D19 | The second room on an east edge receives a section at station 1250 with a 600 span. The insertion includes 950 and 1550, excludes adjacent stations 949 and 1551, and leaves the plan intact. Selected area, corner, member and roof survive serialization. | reference/muro/detail.md | detail-contract, detail-review | - |
| D20 | Wall thickness 220 gives a 110 half. Assigning bottom 140 and top 3950 leaves wall solids from 140 to 3400 and 3600 to 3950 around the roof. Both plan and section accept wall material. | reference/muro/detail.md | detail-contract, detail-review | - |
| D21 | A −120 floor decision on the bay keeps the adjacent finish at zero. Its 200 slab ends at −320. Binding slab 240 instead yields −360 inside and −240 outside the bay. | reference/muro/detail.md | detail-contract, detail-review | - |
| D22 | A ceiling decision at 2850 puts its upper face at 2880 and receives the Board section. | reference/muro/detail.md | detail-contract, coordination | - |
| D23 | The selected roof has top 3600, thickness 200, lower face 3400 and eave −500. Its section receives the Slab part. | reference/muro/detail.md | detail-contract, detail-review | - |
| D24 | The west return reads 160. Its plan receives Return and the corner section receives Seal. | reference/muro/detail.md | detail-contract, coordination | - |
| D25 | The beam reads 6000 along the wall and 400 across it, with base 2200 and top 2700. A lowered beam at cut height accepts a plan web and a section part. | reference/muro/detail.md | detail-contract, coordination | - |
| D26 | Flight G has 300 going, 173 rise per step and 1200 width. The first detail reads floor 1843, rail 900, waist 200, curb 60 or wall 560. Each of nine tread cuts receives 20 of finish. | reference/muro/detail.md | detail-contract, stair-construction, conformance | - |
| D27 | The landing and start are at 1670, the end at 3400. Posts on G sit at steps 1, 4, 7 and 9. Rail datums are 986.5 above post bases. The right side sits at y 3720. Local scope leaves both general views unchanged. | reference/muro/detail.md | detail-contract, stair-construction | - |
| D28 | Even equal thickness assignments on the same wall give GEO03 at the competing placement and identify both declarations and placements. | reference/muro/detail.md | detail-contract, detail-review | - |
| D29 | Importing the 20 length on a stair places the facing from −20 to 0. Importing Trim instead gives the alias facing and its own vertices at (0,0) and (20,90). | reference/muro/detail.md | detail-contract, stair-construction | - |
| D30 | A missing beam reference gives GEO03 at the attachment. A slab comparison requiring 250 against 200 gives GEO03 at the comparison and identifies the owning attachment. | reference/diagnostics/geo.md | detail-contract, detail-review | - |
| D31 | Importing Trim alone on a stair must still yield the same 20 by 90 stone part when a separate part in the defining joint reads wall thickness. | reference/muro/detail.md | selection-contract | - |
| D32 | A section at x −740 across the curved wall must place one Plate when only one crossing lies in the 400 span at the quarter station. A 6000 span covering both crossings must report ambiguity. | reference/form/section.md | selection-contract | - |
| D33 | Nested aliases on the stair retain only the selected stone projections, 40 by 20 in plan and 20 by 90 in section, and a 50 dimension offset. | reference/muro/detail.md | joint-selection | - |
| D34 | A 210 slab gives depth 30. A required wall thickness on the stair points to the expression on line 9. A combined scope reads the receiving ceiling at 2570 and ends at 2590. Missing host values and a degenerate arc report OPN12 at the affected placements with the imported expression location. | reference/muro/detail.md | joint-selection | - |
| D35 | Reading Datum.x and Guide.p2 does not require the wall thickness of Datum.y and Guide.p1. Reading Guide.p1 requires it. | reference/muro/detail.md | joint-selection | - |
| D36 | In either viewing direction, the two stations select the lower or upper intersections at X −740 on radii 5000 and 4990 within 0.45 mm radially and heights 50 to 200. | reference/form/section.md | joint-selection | - |
| D37 | A 4 mm span selects the quarter station. A 10 mm offset follows that crossing outside the span. Moving the cut 10 mm selects nothing. An 80 lateral offset also follows the selected branch. | reference/form/section.md | joint-selection | - |
| D38 | A coincident cut is ambiguous. A missing intersection with radius 4700 reports the placement. | reference/form/section.md | joint-selection | - |
| D39 | Seams may end at the host limit or at the next opening. Crossing either limit by 1 mm fails. | reference/form/plan.md | joint-selection | - |
| D40 | Thickness dimensions resolve to 220 and 300. Invalid group order, incomplete seams, isolated anchors and a 190 seam across a 200 wall fail. | reference/muro/detail.md | joint-selection | - |
| D41 | A TypeError inside joint evaluation propagates unchanged through structural diagnostics. | reference/diagnostics/geo.md | joint-selection | - |
| D42 | A section spans 1600 by default, or 120 to 480 explicitly. The plan cut retains a channel void. Plan profiles extend between 500 and 2100. Local paths stay in one view. Moving the version after a profile or import preserves the glass in every projected view. | reference/muro/detail.md | detail-extent | - |
| D43 | Placement width 1600 overrides 1500. The detail binds height 1600 despite 1900 requested. Both warnings and both difference directions preserve the written dimensions. A joint setting t to 200 places the 1800 mm opening between 2100 and 3900 in plan. A selected part and its referenced vertices use the receiving width. A deferred note reads 1450/1500/350/1850. | reference/diagnostics/opn.md | detail-extent | - |
| D44 | A standalone part prints with its own dimensions and no host, openings or bodies. Earlier headers still require a binding. | reference/muro/detail.md | detail-profile | - |
| D45 | Named points, angles and reflections place section profiles in receiving views and joints, including arc direction, cubic controls and nested aliases. The written anchor survives canonical comparison and both differences. | reference/muro/detail.md | detail-profile | - |
| D46 | Changing the bead from 3 to 4 mm moves its inner corners on both jambs, sill and head of N31 and N32. The rest of the printed cuts stay identical. | reference/drawing.md | detail-profile | - |
| D47 | Three stations include endpoints and keep independent spans. Grid edits retain both difference directions. | reference/muro/detail.md | grid-placement | - |
| D48 | The ceiling and plan project an asymmetric quarter turn with positive X right and positive Y up. In the rotated room (1000,700) lands at (2800,1000). A visible 900 mm overhang adds 180 units at scale 0.2 to the ceiling and roof views. | reference/drawing.md | grid-placement | - |
| D49 | A residual overlap warrants review. Replacing the cut removes the overlap. A second claim fails. | reference/muro/detail.md | grid-placement | - |
| D50 | Museum details select the same reference for the building section and its plan and sample actual surface heights. | reference/drawing.md | grid-placement | - |
| D51 | A semicircle and a closed perimeter place oriented stations without a duplicated endpoint. | reference/muro/detail.md | grid-placement | - |
| D52 | A grid attachment can set a missing height or check a dimension without rewriting the source. | reference/muro/detail.md | grid-placement | - |
| D53 | Elevations, developed faces and stair plans select inserted marks independently. The developed wall and both straight and spiral stair plan layouts contain every selected path vertex. | reference/drawing.md | grid-placement | - |
| D54 | Moving a beam by 100 or 600 moves the clip equally. A quarter turn and a 100 drop place it at (450,1400,90) in the plan and cut. | reference/muro/detail.md | grid-placement | - |
| D55 | A translated row gives x coordinates 1300, 2800 and 4300. Source differences retain local endpoints. | reference/muro/detail.md | grid-placement | - |
| D56 | Shifting a named area and raising its ceiling moves a profile from (600,500,2390) to (800,500,2490). | reference/muro/detail.md | grid-placement | - |
| D57 | An explicitly attached part follows a rotated desk to (2150,1700). The component alone creates no joint. | reference/muro/detail.md | grid-placement | - |
| D58 | The same offset from a turned pad centre and a strip start gives (950,1200,-600) and (3950,200,-300). | reference/muro/detail.md | grid-placement | - |
| D59 | Shortening a beam moves its end-relative detail by 200 mm. A grid station and the column contact stay at x=1500. | reference/muro/detail.md | grid-placement | - |
| D60 | The west edge of the inner floor gives (1000,1900). Moving 20 mm right before turning gives (980,1900). A shared edge at (4000,1500) determines the axis even when either room spans multiple grid frames. | reference/muro/detail.md | grid-placement | - |
| D61 | The axis intersection moves from x=1500 to x=1800. Parallel axes and a crossing outside either member fail. | reference/muro/detail.md | grid-placement | - |
| D62 | A grid pair takes its floor height of 160 mm from the host. Adding L1 sets the datum to zero and changes the written reference. | reference/muro/detail.md | grid-placement | - |
| D63 | The first 1600 mm of a 4200 mm museum window contributes paneA at X 4700 only. A moving cut that traverses its end retains the ordinary opening. | reference/form/section.md | detail-profile | - |
| D64 | Changing the reference at all 16 museum stations retains the receiving bodies, locations, axes, spans and world heights of profile vertices. | reference/muro/detail.md | grid-placement | - |
| D65 | A rotated wing, moved rooflight and cubic rim, shifted joinery and revised structure put the beam clip at -13800 and the mat clip at -19750. | reference/muro/detail.md | grid-placement | - |
| D66 | When D1 crosses the end of paneA, P1, P5 and P6 report the retained opening. Suppressing details, cropping out the insert or cutting elsewhere adds no such warning. Restoring full width clears it. MCP returns the selected warning separately and preserves each of the seven SVGs. | reference/drawing.md | detail-profile | - |
