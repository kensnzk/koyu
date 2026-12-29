---
title: Installing koyu
mode: howto
---

# Installing koyu

Choose [npm](#from-npm), [a local package](#from-a-local-package) or [a source checkout](#from-source). Check `koyu --version` for the newest muro version that the installed command reads.

## What you need

**Node.js 22 or newer.** The package has no runtime npm dependencies. [PDF frames and printing](../reference/cli/sheet.md#print-pdf) use additional local tools.

```sh
node --version
```

```text
v26.5.0
```

## From npm

### Try it once

Save [the example below](#confirming-it-works) as `first.muro`, then
check it with `npx`.

```sh
npx -p @kensnzk/koyu koyu check first.muro
```

```text
✔ Consistent — 2 spaces / 1 boundary
  Structural consistency only — architectural validity is what koyu validate says, separately
```

### Install it into a project

Make an npm project in the directory that holds your `.muro` files and add koyu as a devDependency. This is the route to take if `koyu check` is going to be a gate in CI.

```sh
npm install --save-dev @kensnzk/koyu
```

Two executables land in `node_modules/.bin/`.

```text
koyu
koyu-mcp
```

`npm run` scripts can then call them by name alone.

```json
{
  "scripts": {
    "check": "koyu check building/main.muro"
  }
}
```

### Install it everywhere

```sh
npm install --global @kensnzk/koyu
```

`koyu` and `koyu-mcp` go on your PATH.

## From a local package

In a checkout with development dependencies installed, run `npm run build`
and `npm pack --offline --ignore-scripts`. Copy the resulting `.tgz` to an
empty directory and run the following commands there.

```sh
npm init -y
npm install --offline --ignore-scripts --no-audit --no-fund ./kensnzk-koyu-*.tgz
./node_modules/.bin/koyu --version
./node_modules/.bin/koyu sheet node_modules/@kensnzk/koyu/examples/joined-library/drawings.muro --check
```

The [MCP server](../howto/install-mcp.md) in this directory is
`node_modules/.bin/koyu-mcp`. Use its absolute path to select this build.
Agent skills are separate archives. Extract each into the client's
skills directory with its top-level folder intact.

## From source

Take this route when you want to work on the notation itself, or run ahead of the published version. [The tutorial](index.md) is written along this route.

```sh
git clone https://github.com/kensnzk/koyu.git
cd koyu
npm install
```

Inside the repository these two mean the same thing.

```sh
npx tsx src/cli.ts check examples/two-rooms.muro
npm run koyu -- check examples/two-rooms.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

It runs straight from the TypeScript, so no build step is needed. If you want the built artefact, `npm run build` emits `dist/`, and `node dist/cli.js` gives the same answers.

```sh
npm run build
node dist/cli.js check examples/two-rooms.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

## Confirming it works

Save the following file as `first.muro`.

```muro
muro 2.1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

```sh
koyu check first.muro
koyu plan first.muro -o first.svg
```

```text
✔ Consistent — 2 spaces / 1 boundary
  Structural consistency only — architectural validity is what koyu validate says, separately
Generated the plan: first.svg
```

`check` counts the room and the exterior as two spaces. Open `first.svg`
in a browser to see how their single boundary encloses all four sides
of the room. [Your first .muro](index.md) takes it from there.

## About the output

CLI diagnostics and findings are in English. For generated sheet labels, select English or Japanese in the [drawing entry](../reference/drawing.md). Authored names keep their spelling.

`check` exits 0 when there are no errors, including when there are warnings. It exits 1 for errors, including read and parse failures, or for warnings with `--strict`. Missing arguments give exit 2. Wiring that into a pipeline is in [Running koyu in CI](../reference/cli/ci.md).

## What sits next to it

- **Editor support** — a VS Code extension colours `.muro` and mirrors `check` on every save. See [Editor support](../reference/cli/editor.md).
- [Connect koyu to an MCP client](../howto/install-mcp.md).
- **Driving it from a program** — call the same derivations from TypeScript. See [Reading a building from a program](first-program.md).
