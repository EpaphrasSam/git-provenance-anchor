# Batch 3 report

Commit `41141ec` (`41141ec0467bfbec06981eca8c010c187e4a68ef`), subject `feat: enforce the release record where code is fetched (2.1.0)`. `git status --short` was empty before `npm ci`. Nothing was committed, pushed, tagged, published, or written to the chain. `gpa bind` was not run.

`npm ci`, `npm run build:cli`, and `npm test` were run in `git-provenance-anchor`. The suite ended **82 passing, 1 failing**, exit 1. The failure was not changed:

```
1) git-tree hasher
     matches Ubuntu git write-tree for the same fixture layout:
   Error: Timeout of 60000ms exceeded. For async tests and hooks, ensure "done()" is called; if returning a Promise, ensure it resolves. (C:\Users\isine\OneDrive\Documents\Claude\Projects\MPhil Thesis\git-provenance-anchor\test\cli\git-tree.test.ts)
```

Two command-line quotes were required because the repository path contains a space. `node` was invoked as `node "$R/cli/bin/gpa.js"`, and the hook setting as `git -c "core.hooksPath=$R/hooks"`. Without the quotes, Git Bash splits `MPhil` from `Thesis`. No file inside `git-provenance-anchor` was edited.

Times are wall-clock milliseconds around each command. Tag lines from the reference-transaction hook are printed twice on a clone, because Git calls that hook twice. One copy is given below.

The usual tag lines, when every public endpoint answers, are:

```
gpa: project 0xd5a2d84a... read from the tags' manifest (trust on first use)
gpa: v0.1.0-m1: warning, no release record for this tag
gpa: v0.2.0-m2: warning, no release record for this tag
gpa: v0.3.0-m3: warning, no release record for this tag
gpa: v0.4.0-m4: matches its release record
gpa: v0.5.0: warning, no release record for this tag
gpa: v0.5.1: warning, no release record for this tag
gpa: v0.5.2: warning, no release record for this tag
gpa: v0.5.3: matches its release record
gpa: v0.5.4: matches its release record
gpa: v1.0.0: matches its release record on 1 of 3 networks
gpa: v1.0.1: matches its release record
gpa: v2.0.0: matches its release record
gpa: v2.0.1: matches its release record
```

On `hidden.git`, `v2.0.1` is not in that list, because the tag was deleted from the mirror.

## Task A: listing records on each network

`gpa anchors --project $PID --network <network>`, then `wc -l` on its output.

| Network | ms | gpa exit | lines |
| --- | ---: | ---: | ---: |
| arbitrumOne | 6245 | 0 | 7 |
| opMainnet | 49095 | 1 | 0 |
| zkSyncEra | 6445 | 0 | 6 |

Arbitrum One listed seven tag records (v0.4.0-m4, v0.5.3, v0.5.4, v1.0.0, v1.0.1, v2.0.0, v2.0.1). zkSync Era listed the same set except v1.0.0. OP Mainnet returned no lines. Its stderr, copied exactly:

```
could not coalesce error (error={ "code": -32016, "message": "Your IP has exceeded its requests per second capacity. Please consider using a dedicated API provider: https://community.optimism.io/docs/useful-tools/providers" }, payload={ "id": 308, "jsonrpc": "2.0", "method": "eth_getLogs", "params": [ { "address": "0x18600ecbc47ac362240b2cd87d92345ed426dc08", "fromBlock": "0x965d0a9", "toBlock": "0x965d490", "topics": [ "0x925d2f0160c84aa1275896ea7ca8e5c4d10867db9fd96393477c978bc30679f1", "0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e" ] } ] }, code=UNKNOWN_ERROR, version=6.17.0)
```

Fresh clone of the real repository: 7435 ms, exit 0. Then `gpa reverify` on all three networks: 48325 ms, exit 1.

```
status: fail
opMainnet TAG *: network_error (could not coalesce error (error={ "code": -32016, "message": "Your IP has exceeded its requests per second capacity. Please consider using a dedicated API provider: https://community.optimism.io/docs/useful-tools/providers" }, payload={ "id": 308, "jsonrpc": "2.0", "method": "eth_getLogs", "params": [ { "address": "0x18600ecbc47ac362240b2cd87d92345ed426dc08", "fromBlock": "0x965d0a9", "toBlock": "0x965d490", "topics": [ "0x925d2f0160c84aa1275896ea7ca8e5c4d10867db9fd96393477c978bc30679f1", "0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e" ] } ] }, code=UNKNOWN_ERROR, version=6.17.0))
```

Every Arbitrum tag line in that reverify was `ok`. zkSync was `ok` for the same tags, and `zkSyncEra TAG v1.0.0: missing_anchor (Configured network has no corresponding anchor)`. The status is fail because OP Mainnet could not be listed. Arbitrum and zkSync each finished a full list in about 6 seconds.

## Task B: hidden release, three runs

`git` clone of `hidden.git` with the 2.1.0 hooks and the three networks. Each run exited 0 and kept the folder. The tag lines were the usual set without `v2.0.1`, printed twice. The line after that is the missing-release check.

| Run | ms | exit | line after the tag lines |
| --- | ---: | ---: | --- |
| 1 | 147430 | 0 | `gpa: could not list the recorded releases within 60 s; run 'gpa reverify' to check for hidden releases` |
| 2 | 138593 | 0 | `gpa: recorded release(s) missing from this clone: v2.0.1` |
| 3 | 132149 | 0 | `gpa: recorded release(s) missing from this clone: v2.0.1` |

Run 1 hit the 60 second limit and did not name `v2.0.1`. Runs 2 and 3 finished the list and named it. The clone was kept in all three.

## Task C: honest clone and moved tag

Honest clone of the real repository, three runs. Tag lines were the usual set, including `gpa: v2.0.1: matches its release record`, printed twice. Exit 0 every time.

| Run | ms | exit | lines after the last tag line |
| --- | ---: | ---: | --- |
| 1 | 387064 | 0 | file checkout, then `gpa: could not list the recorded releases within 60 s; run 'gpa reverify' to check for hidden releases` |
| 2 | 162681 | 0 | `gpa: could not list the recorded releases within 60 s; run 'gpa reverify' to check for hidden releases` |
| 3 | 138106 | 0 | file checkout only. No `gpa:` line after the last tag line. |

Run 1 followed straight after the OP rate-limit errors in Task A, and the tag check itself was slow. Run 3 did not print the 60 second message and did not print a missing-release line, which is what a finished list looks like when every recorded tag is present.

Moved clone of `fake.git`, three runs. Same tag lines up to `v2.0.0`, then `v2.0.1` refused on all three networks. Exit 128. No folder was left, and there was no post-checkout line: Git aborted in the prepared phase, before checkout.

```
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```

| Run | ms | exit |
| --- | ---: | ---: |
| 1 | 27842 | 128 |
| 2 | 24959 | 128 |
| 3 | 25025 | 128 |

`v1.0.0` was still `matches its release record on 1 of 3 networks` on these runs.

## Task D: endpoints that do not answer

All three RPC variables set to `http://127.0.0.1:9`.

d1, default (refuse when nothing can be read): 23281 ms, exit 128, `d1_exists:no`. For every tag, three `could not read` lines and then a refusal. One tag, copied exactly; the other twelve tags used the same four lines:

```
gpa: v0.1.0-m1: could not read arbitrumOne (connect ECONNREFUSED 127.0.0.1:9)
gpa: v0.1.0-m1: could not read opMainnet (connect ECONNREFUSED 127.0.0.1:9)
gpa: v0.1.0-m1: could not read zkSyncEra (connect ECONNREFUSED 127.0.0.1:9)
gpa: v0.1.0-m1: REFUSED, no network could be read
```

Then:

```
gpa: 13 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```

d2, the same dead endpoints with `gpa.failClosed=false`: 141826 ms, exit 0, `d2_exists:yes`. It warned and continued. First lines:

```
gpa: could not read the repository binding on arbitrumOne; continuing without it there
gpa: could not read the repository binding on opMainnet; continuing without it there
gpa: could not read the repository binding on zkSyncEra; continuing without it there
```

Each tag then ended `warning, no network could be read` instead of `REFUSED`. That set was printed twice. There was no `could not list` line.

d3, only `OP_MAINNET_RPC_URL=http://127.0.0.1:9`: 175835 ms, exit 0, `d3_exists:yes`. OP could not be read. The recorded tags still matched on the other networks:

```
gpa: v0.4.0-m4: matches its release record on 2 of 3 networks
gpa: v0.5.3: matches its release record on 2 of 3 networks
gpa: v0.5.4: matches its release record on 2 of 3 networks
gpa: v1.0.0: matches its release record on 1 of 3 networks
gpa: v1.0.1: matches its release record on 2 of 3 networks
gpa: v2.0.0: matches its release record on 2 of 3 networks
gpa: v2.0.1: matches its release record on 2 of 3 networks
```

Tags with no record stayed `warning, no release record for this tag`, with a `could not read opMainnet` line beside each one. Printed twice. `v1.0.0` stays on 1 of 3 because only Arbitrum has that record, and OP was the dead endpoint.

## Task E: download, binding, clone

v2.0.1 archive: 19376 ms, exit 0.

```
status: pass
Artifact tree hash matches the on-chain anchor
saved C:\Users\isine\gpa-hooktest\e\v201.tar.gz
```

v1.0.0 archive: 11673 ms, exit 0.

```
status: pass
Artifact tree hash matches the on-chain anchor; recorded on 1 of 3 networks (no record on opMainnet, zkSyncEra)
saved C:\Users\isine\gpa-hooktest\e\v100.tar.gz
```

Tampered `changed.tar.gz` from batch 2: 12420 ms, exit 1. `bad.tar.gz` was not in the directory listing.

```
status: fail
Artifact tree hash does not match any on-chain anchor (undeclared extras or content mismatch)
REFUSED: the v2.0.1 archive does not match its release record; nothing saved
```

`ls` showed `v100.tar.gz` and `v201.tar.gz` only.

`gpa binding`: 6645 ms, exit 0.

```
github.com/epaphrassam/git-provenance-anchor -> 0x95fbc5ceaf0050b0385157ec130115086588884eb190fdc1ae68e9544162d22a
arbitrumOne: not bound
opMainnet: not bound
zkSyncEra: not bound
```

`gpa clone` of the real repository: 262307 ms, exit 0. Tag lines were the usual set, printed twice, including `v2.0.1: matches its release record` and `v1.0.0` on 1 of 3. No line after the last tag line other than Git's file checkout. `core.hooksPath` in that clone:

```
C:\Users\isine\OneDrive\Documents\Claude\Projects\MPhil Thesis\git-provenance-anchor\hooks
```

## What this shows about the missing-release check

Listing the project's records is about 6 seconds on Arbitrum One and about 6 seconds on zkSync Era. The public OP Mainnet endpoint did not return a list: it answered HTTP-style JSON-RPC `-32016`, over the request-rate limit, after 49 seconds. `gpa reverify` then failed in 48 seconds for that reason, with `status: fail`.

The 60 second limit inside `gpa` did fire. On the hidden-release clone it fired once in three runs, and on the honest clone it fired twice in three. When it fires, the clone still exits 0, and a hidden `v2.0.1` is not named. When the list finishes, the hidden tag is named, and an honest clone prints nothing further. Even the runs that finished the list took 132 to 147 seconds for the hidden clone, because judging the tags is the larger part of the wall time once OP is rate-limiting `eth_getLogs`.
