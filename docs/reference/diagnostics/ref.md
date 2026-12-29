---
title: REF — reference diagnostics
mode: reference
---

# REF — reference diagnostics

## REF01 — references an undefined space {#ref01}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /L1/zzz
boundary /L1/a /out
```

`References an undefined space: /L1/zzz`

Check the spelling (`/L1/bed` versus `/L1/bedroom`), the `space` declaration and the base layer's `import`. [`koyu layers`](../cli/layers.md) lists the loaded files. A `boundary` may refer forward to a space. Declare grids, levels and [paths](../muro/paths.md) before use.

The diagnostic names the referencing file. Its `path` contains both ends, for example `["/L1/a", "/L1/zzz"]`. Two missing ends give two REF01s. Koyu skips segment and opening checks until both resolve. Then [BND](bnd.md) or [OPN](opn.md) can appear.
