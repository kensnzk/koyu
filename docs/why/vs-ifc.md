---
title: "Muro, BIM, IFC and USD"
mode: explanation
---

# Muro, BIM, IFC and USD

BIM (Building Information Modeling) combines building geometry and attributes. In tools such as Revit and Archicad, access to the authoring database depends on the tool's interface and API. A muro project exposes the declarations as text.

## Space and identity in muro {#space-and-identity}

Muro records spaces and boundaries. Koyu derives adjacency, routes and drawings. Paths locate declarations, [`uid`](../reference/identity.md) can preserve identity across renames and [layers](composition-is-for-time.md) compose changes.

## Two rooms and their doors {#two-rooms}

In the [two-room comparison](../examples/vs-ifc.md#what-the-measurements-say), IFC4 uses extrusions and IFCX uses meshes. Muro records rooms and connections. A door belongs to the boundary between two named spaces, so [the route query](../examples/vs-ifc.md#they-can-answer-different-questions) can count doors directly. The comparison omits the windows in the bundled example.

[Generate separate copies](../examples/vs-ifc.md#reproducing-it) and count selected entities and meshes in the IFC4 file. The bundled files use different identifiers.

In `complex`, nine `space` lines cover the core from B2 to L19. Storey ranges also repeat hotel, podium and office rooms. [Compare source size with expanded canonical JSON](../examples/vs-ifc.md#it-still-fits-an-order-of-magnitude-up).

## Mapping space relations to BOT {#bot--the-shape-is-close-so-the-projection-is-trivial}

An ontology defines entities and relationships. A one-way projection to the Building Topology Ontology (BOT) can map spaces to `bot:Space`, storeys to `bot:Storey`, boundaries to `bot:Interface` and adjacency to `bot:adjacentZone`. IndoorGML uses cellular space and a dual graph. CityGML and PLATEAU describe cities in 3D.

## Layering and USD {#usd--borrow-the-mechanism-only}

OpenUSD (Universal Scene Description) composes layers at paths such as `/World/Building/Room`. A stronger layer can override a value without changing its source. Muro also uses layer references, path-based edits and namespaced attributes. It defines architectural meanings for spaces, boundaries and levels, then derives meshes. Git branches can hold alternative designs.

## Interoperability limits {#the-interoperability-policy--build-an-exit-not-a-round-trip}

[Canonical JSON](../reference/json/index.md), identifiers and graph queries support read-only projections. An importer must handle source-specific data outside core. Only shapes and relations expressible in muro can be reproduced. See [IFC4 coverage](ifc4-coverage.md) and [conversion limits](../reference/scope.md#limits).

## IFC exchange files {#ifc}

Industry Foundation Classes (IFC) is buildingSMART's open standard for exchanging building models. In a STEP Physical File (`.ifc`), entities refer to each other by instance numbers.

```text
#42=IFCWALLSTANDARDCASE('1a2b3c...',#5,'Wall-001',$,$,#43,#51,$);
#43=IFCLOCALPLACEMENT(#12,#44);
```

Re-exporting can renumber instances, obscuring changes in a text diff. A common data environment (CDE) can track file revisions.

`IfcSpace` represents a room or region. An export may omit spaces or omit connection geometry from `IfcRelSpaceBoundary`. See the [IFC4 example](../examples/vs-ifc.md#what-is-inside-the-ifc4-version) for the exported entities and omissions.

### IFC5 and IFCX

The [IFCX example](../examples/vs-ifc.md#what-is-inside-the-ifcx-version) uses an experimental JSON format for IFC5. A node has the form `{ path, children?, inherits?, attributes? }`. `children` maps names to UUIDs. `inherits` can reference a prototype, such as a window type. Attributes use namespaces such as `bsi::ifc::prop::FireRating`. Nodes at the same path can overlay one another within or across files.
