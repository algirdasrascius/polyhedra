# Polyhedra Lines

A 3D rotation puzzle, a generalisation of [Buckyball Lines](https://github.com/algirdasrascius/buckyball) to 110 solids:

- 5 [Platonic solids](https://mathworld.wolfram.com/PlatonicSolid.html)
- 13 [Archimedean solids](https://mathworld.wolfram.com/ArchimedeanSolid.html)
- 92 [Johnson solids](https://mathworld.wolfram.com/JohnsonSolid.html)

Every face carries pieces of colored lines and starts randomly rotated. Turn the faces until every line connects across every edge.

**Play:** https://algirdasrascius.github.io/polyhedra/

## How to play

- **Tap / click** a face to rotate it clockwise.
- **Right-click** or **Shift+click** rotates counter-clockwise.
- **Drag** to spin the solid; **pinch / scroll** to zoom.
- The puzzle is solved when the *mismatched* counter reaches 0: along every edge, both neighbouring faces show the same line color (or both show none).

Choose the kind of solid, the shape, **3–6 colors**, a line density and the share of **open lines** (lines with ends, as opposed to closed loops) from the bottom bar. **New game** makes a new random puzzle with these settings; **Random** also picks the solid, colors, density and share at random. *Show solved faces* tints faces whose edges all match.

## Rules of the line drawing

- Each edge is crossed at its midpoint by at most one line.
- A face never holds two pieces of the same color.
- Any face can hold a line end (drawn as a dot), but at most one.
- Every line is either a loop or a path between two different faces.
- A face with lines on all its edges has an end exactly when its number of sides is odd, so the highest densities cannot be reached with every share of open lines.

## How it works

**Solids** ([src/solids.ts](src/solids.ts)): vertex coordinates are computed, not stored. Platonic and Archimedean solids come from symmetric point sets; most Johnson solids are assembled the way they are named, by stacking pyramids, cupolas, rotundas and (anti)prisms or by augmenting, diminishing and gyrating other solids. Only a few irregular ones use numerically solved constants. The faces follow from the convex hull.

**Puzzles** ([src/generator.ts](src/generator.ts)): a solution is an edge coloring that satisfies the rules above. Starting from an empty drawing, the generator applies random moves that keep it valid: drawing or erasing single edges, toggling a color around a vertex, filling empty loops and swapping colors. Simulated annealing steers it towards the requested density and share of open lines, and away from very short loops. Faces are then randomly rotated, so every puzzle is solvable.

The share of open lines takes precedence and is met as closely as the number of lines allows; the density is a best effort. With few colors, a large face cannot use all its edges (a decagon with 3 colors has at most 6 of 10), and a triangle without a line end uses at most 2 of 3.

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev          # dev server at http://localhost:5173
npm run build        # type-check and build dist/index.html (single self-contained file)
npm run favicon      # draw a new src/favicon.svg: a solved snub dodecahedron
npm run test:solids  # check all solids: face counts, regularity, convexity, symmetry
npm run test:lines   # check that lines meet edges at their midpoints at 90 degrees
npm run test:gen     # validate generated puzzles for all solids, colors and densities
```

| File | Purpose |
| --- | --- |
| [src/geometry.ts](src/geometry.ts) | Convex hull, polyhedron topology |
| [src/solids.ts](src/solids.ts) | Catalogue of the 110 solids |
| [src/generator.ts](src/generator.ts) | Puzzle generation and rule validation |
| [src/lines.ts](src/lines.ts) | Shapes of the line pieces on a face |
| [src/view.ts](src/view.ts) | three.js rendering of faces and lines |
| [src/main.ts](src/main.ts) | Game state, input handling, UI |

Pushing to `main` builds and deploys to GitHub Pages via [.github/workflows/pages.yml](.github/workflows/pages.yml).
