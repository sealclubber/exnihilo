# Vendored: Azgaar's Fantasy Map Generator

`afmg/` is the `src/` folder of [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator)
at commit `2f7c7742e2bb2058bb58a3535bc195c5acc32412` (Dec 4, 2026, version 1.161.0), copied as it is on
Dec 4, 2026, with AFMG's `LICENSE` (MIT) beside it. Phase 7C moved the pin here from `2d95440` (1.159.0) for the
name bases of 1.160 (`afmg/data/name-bases/`, one file per base).

Nothing under `afmg/` is edited. AFMG's interface folders (`assets`, `controllers`, `renderers`, `ui`, `app`)
are kept because the generator imports from `ui/`; the bundler leaves out what the generator does not use.
AFMG loads its name bases with Vite's `import.meta.glob`; `scripts/build.ts` replaces that one call as the file
is read, and fails the build if it is no longer there. Pruning the copy comes later, under the same tests
(`packages/worldgen/test`).
