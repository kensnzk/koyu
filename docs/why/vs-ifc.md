---
title: Comparison with IFC and USD
mode: explanation
---

# Comparison with IFC and USD

[BIM, IFC and USD basics](bim-ifc-usd.md) introduces the terms. This comparison looks at which information a reader gets directly from a declaration and which information it has to derive.

## Where each one stands

In muro, spaces and boundaries are inputs. The processor derives adjacency, routes and drawings. Paths locate declarations, [`uid`](../reference/identity.md) can preserve identity across renames, and [layers](composition-is-for-time.md) compose changes. IFC space boundaries, IndoorGML’s dual graph and BOT interfaces offer related ways to describe topology.

## The same two rooms in three worlds

The [measured comparison](../examples/vs-ifc.md#what-the-measurements-say) distinguishes the bundled two-room model, which includes windows, from the windowless input used for comparison with IFC4 and IFCX. The IFC4 file describes extruded elements. The IFCX file carries meshes. The muro file describes the rooms and the relations from which koyu derives the geometry.

### Can it answer the question?

A door on a boundary connects the two named spaces. Consequently the route query can count doors without reconstructing connectivity from solids.

```sh
npx tsx src/cli.ts doors examples/two-rooms.muro /L1/a /out
```

```text
2 doors — /L1/a → /L1/b → /out
```

An imported shape is only reproducible in muro if its geometry and relations can be expressed by the notation. See [the IFC4 example](../examples/vs-ifc.md#they-can-answer-different-questions) for the relationship chain.

## Measuring an order of magnitude up

In `complex`, nine `space` lines cover the core from B2 to L19. The hotel, podium and offices also repeat rooms across storeys. Expansion changes the number of records in the [canonical JSON](../reference/json/index.md) without requiring a separate declaration for each room. See [the measurements](../examples/vs-ifc.md#it-still-fits-an-order-of-magnitude-up).

## Mapping space relations to BOT {#bot--the-shape-is-close-so-the-projection-is-trivial}

A one-way projection can represent spaces as `bot:Space`, storeys as `bot:Storey`, boundaries as `bot:Interface` and adjacency as `bot:adjacentZone`. This mapping describes topology. It does not promise an importer or a lossless conversion.

## Layering and USD {#usd--borrow-the-mechanism-only}

Muro uses layered edits at paths, references to other layers and namespaced attributes. It supplies its own meanings for spaces, boundaries and levels. Meshes are derived. Alternative designs can live on separate Git branches.

## Interoperability limits {#the-interoperability-policy--build-an-exit-not-a-round-trip}

[Canonical JSON](../reference/json/index.md), identifiers and graph queries support read-only projections. Importers must handle source-specific information outside core. See [conversion limits](../reference/not-held.md) before assuming round-trip fidelity.

## Reproducing this

The [measurement procedure](../examples/vs-ifc.md#reproducing-it) gives the inputs and counting method. These commands overwrite the two comparison files with deterministic output.

```sh
npx tsx examples/comparison/gen-ifc4.ts > examples/comparison/two-rooms.ifc
npx tsx examples/comparison/gen-ifcx.ts > examples/comparison/two-rooms.ifcx
npx tsx examples/comparison/validate-ifc.ts examples/comparison/two-rooms.ifc
```

<a id="next"></a>

**Related** · [IFC4 coverage](ifc4-coverage.md) · [Level of detail](resolution.md) · [Notation format comparison](dsl-not-yaml.md) · [Canonical JSON](../reference/json/index.md)
