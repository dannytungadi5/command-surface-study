# command-surface-study

Three reusable interaction patterns for a keyboard-first product surface, written from scratch and tested. This is the study behind a Clone Hackathon Round 1 dossier: it does not build a product, it proves the three pieces that are easy to claim and hard to get right.

No dependencies. Node 22 or newer.

## Run it

```sh
npm test        # unit suite: node --test test.mjs
npm run bench   # ranking benchmark over 5,000 commands and 200 queries
```

`npm run bench` writes `numbers.json` and prints the same numbers.

## What is here

| file | what it covers |
| --- | --- |
| `focus.mjs` | mode stack: root, command, action panel. Escape pops one frame and closes only at the root; Mod+Escape resets; the panel toggles only from a command frame; selection is clamped when a list shrinks; the parent selection survives a pop |
| `session.mjs` | wires the focus stack to the store so an undo also returns focus to a frame that exists |
| `async.mjs` | one command at a time with progress, cancel, failure, and stale-result rejection through a generation counter |
| `store.mjs` | undo with a coalescing window, redo, versioned persistence over injected storage, corrupt and wrong-version data reported and discarded, quota failure kept in memory |
| `rank.mjs` | ranking appendix: fuzzy subsequence scoring, multi-token AND, frecency with a seven-day half-life, deterministic tie-breaks |
| `test.mjs` | the suite: 28 tests |
| `bench.mjs` | the benchmark: 5,000 commands, 200 queries, top 20 |
| `result.txt` | output of the last full run |
| `numbers.json` | benchmark output from that run |

## Last run

`npm test`: 28 tests, 28 pass, 0 fail (Node v22.24.0).

`npm run bench`: median 4.6 to 4.8 ms, p95 5.9 to 6.0 ms, max 23 to 24 ms, 177 of 200 queries matched, over 5,000 commands and 200 queries at top 20. Timings move by a few tenths between runs on the same machine; re-run the command above for your own numbers.

## Scope

Pointer input, rendering, animation timing, accessibility trees and layout are product work, built in the finale. The modules here are framework-free so they drop into any UI layer without rewriting the rules they encode.

MIT licensed.
