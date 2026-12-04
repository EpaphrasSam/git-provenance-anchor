# Batch 4 report

Commit `7a4e6a7` (`7a4e6a75cfdb8de0acb2dd16138c6162ee1bc330`), subject `feat: enforce the release record where code is fetched (2.1.0)`. `git status --short` was empty. Nothing was committed, pushed, published, or written to the chain.

The previous public-network run ended at 14:01:33Z. This batch's network commands started after the build and tests, which began at 14:36Z, so the wait was longer than 10 minutes.

`npm run build:cli` exited 0. `wsl -e git --version` printed `git version 2.43.0` and exited 0. `npm test` then ended **82 passing, 1 failing**, exit 1. The WSL comparison still failed, with this message:

```
1) git-tree hasher
     matches Ubuntu git write-tree for the same fixture layout:
   Error: Timeout of 60000ms exceeded. For async tests and hooks, ensure "done()" is called; if returning a Promise, ensure it resolves. (C:\Users\isine\OneDrive\Documents\Claude\Projects\MPhil Thesis\git-provenance-anchor\test\cli\git-tree.test.ts)
```

The hooks path was passed as `git -c "core.hooksPath=$R/hooks"` and `gpa` as `node "$R/cli/bin/gpa.js"`, because the repository path contains a space. No file inside `git-provenance-anchor` was edited.

Times are wall-clock milliseconds. On a clone, Git calls the reference-transaction hook twice, so the tag lines below were printed twice. One copy is shown.

There was no `-32016` line in this batch.

## Task A: default clones

Honest clone of the real repository. Exit 0 each time. The tag lines were the full set, including `gpa: v1.0.0: matches its release record on 1 of 3 networks` and `gpa: v2.0.1: matches its release record`. Nothing was printed after the last tag line except Git's file checkout. The missing-release check did not print.

| Run | ms | exit |
| --- | ---: | ---: |
| 1 | 84737 | 0 |
| 2 | 88483 | 0 |
| 3 | 82966 | 0 |

Moved clone of `fake.git`. Exit 128 each time. `v2.0.1` was refused on all three networks, then Git aborted before checkout:

```
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```

| Run | ms | exit |
| --- | ---: | ---: |
| 1 | 24622 | 128 |
| 2 | 24622 | 128 |
| 3 | 24465 | 128 |

These are not the expected times. The honest clones were about 83 to 88 seconds, not about 11. The moved-tag refusals were about 24.5 seconds, not 5 to 6.

## Task B: listing, then reverify

`gpa anchors` per network. Each finished. No stderr, and no rate-limit line.

| Network | ms | gpa exit | lines |
| --- | ---: | ---: | ---: |
| arbitrumOne | 6763 | 0 | 7 |
| opMainnet | 166973 | 0 | 7 |
| zkSyncEra | 5629 | 0 | 6 |

OP Mainnet's seven lines were the `main` snapshot plus tags v0.4.0-m4, v0.5.3, v0.5.4, v1.0.1, v2.0.0, and v2.0.1. Arbitrum's seven were the tags including v1.0.0 and not the `main` snapshot. zkSync's six were the tags except v1.0.0.

Plain clone: 7645 ms, exit 0. `gpa reverify` on all three networks: 167738 ms, exit 1.

```
status: fail
```

The tag rows were `ok` on every network that holds them. The fail is not a rate limit. The lines that are not `ok` are:

```
arbitrumOne SNAPSHOT main: missing_anchor (Configured network has no corresponding anchor)
opMainnet TAG v1.0.0: missing_anchor (Configured network has no corresponding anchor)
opMainnet SNAPSHOT main: moved current=b8f596c3abe4f6debdc89395379f7181ca4bcff8 anchored=9bbb494a8d862b597e27bfd69f798ba6ce00fc41
zkSyncEra TAG v1.0.0: missing_anchor (Configured network has no corresponding anchor)
zkSyncEra SNAPSHOT main: missing_anchor (Configured network has no corresponding anchor)
```

OP's list finished, and it took 167 seconds. Arbitrum and zkSync were still about 6 seconds.

## Task C: hidden release, check switched on

One clone of `hidden.git` with `gpa.checkMissing=true`. 104023 ms, exit 0. The tag lines were the usual set without `v2.0.1`, printed twice. After them:

```
gpa: could not list the recorded releases within 60 s; run 'gpa reverify' to check for hidden releases
```

It did not name `v2.0.1`. The clone was kept.
