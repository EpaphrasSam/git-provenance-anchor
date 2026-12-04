# Report 5: where the slow clones spend their time

Date: 2026-12-04. Machine: same Windows machine, Git Bash, Node v24.16.0. Read only: no transactions, no keys, no bind/register/anchor/allowlist, no commit, push or publish, no code changes.

## Setup

```
$ git log --oneline -1
2b38ff7 feat: enforce the release record where code is fetched (2.1.0)
$ git status --short
$ npm run build:cli

> git-provenance-anchor@2.1.0 build:cli
> tsc -p tsconfig.cli.json

$ git diff --stat f358900 HEAD -- test/cli/git-tree.test.ts cli/src/lib/git-tree.ts cli/src/lib/git-exec.ts
(diff exit: 0)
$ cd ~/gpa-hooktest -> /c/Users/isine/gpa-hooktest
copied prototype hook
total 28
drwxr-xr-x 1 isine 197609     0 Dec  4 15:05 .
drwxr-xr-x 1 isine 197609     0 Dec  4 15:27 ..
-rwxr-xr-x 1 isine 197609 19349 Dec  4 15:27 reference-transaction
```

HEAD is 2b38ff7 and the tree is clean. The build passed. `git diff --stat f358900 HEAD` for the three git-tree files printed nothing, so 2.1.0 did not change the code or test behind the `matches Ubuntu git write-tree` timeout.

## Task A: endpoint response times

curl on this machine printed the `\n` in the `-w` format as a literal `/n`, so all fifteen results came out on one line. Here they are split one per line, with the numbers unchanged:

```
https://arb1.arbitrum.io/rpc 000 12.030082s
https://arb1.arbitrum.io/rpc 000 199.154572s
https://arb1.arbitrum.io/rpc 200 1.267188s
https://arb1.arbitrum.io/rpc 200 0.532932s
https://arb1.arbitrum.io/rpc 200 1.134166s
https://mainnet.optimism.io 200 0.817831s
https://mainnet.optimism.io 200 0.814990s
https://mainnet.optimism.io 200 0.764523s
https://mainnet.optimism.io 200 0.554844s
https://mainnet.optimism.io 200 0.611153s
https://mainnet.era.zksync.io 200 0.840290s
https://mainnet.era.zksync.io 200 0.587097s
https://mainnet.era.zksync.io 200 0.603907s
https://mainnet.era.zksync.io 200 0.728849s
https://mainnet.era.zksync.io 200 1.234677s
```

Raw output as printed:

```
https://arb1.arbitrum.io/rpc 000 12.030082s/nhttps://arb1.arbitrum.io/rpc 000 199.154572s/nhttps://arb1.arbitrum.io/rpc 200 1.267188s/nhttps://arb1.arbitrum.io/rpc 200 0.532932s/nhttps://arb1.arbitrum.io/rpc 200 1.134166s/nhttps://mainnet.optimism.io 200 0.817831s/nhttps://mainnet.optimism.io 200 0.814990s/nhttps://mainnet.optimism.io 200 0.764523s/nhttps://mainnet.optimism.io 200 0.554844s/nhttps://mainnet.optimism.io 200 0.611153s/nhttps://mainnet.era.zksync.io 200 0.840290s/nhttps://mainnet.era.zksync.io 200 0.587097s/nhttps://mainnet.era.zksync.io 200 0.603907s/nhttps://mainnet.era.zksync.io 200 0.728849s/nhttps://mainnet.era.zksync.io 200 1.234677s/n```

The first two Arbitrum One calls failed with HTTP code 000 (no response) after 12.0 s and 199.2 s. The other three Arbitrum calls took between 0.53 and 1.27 s. OP Mainnet took 0.55 to 0.82 s and zkSync Era took 0.59 to 1.23 s.

## Task B, as written

I ran the four commands exactly as given, in order, back to back, with `GPA_DEBUG=1`. Three of the four did not measure what they were meant to:

- Runs 1 and 3 (new hook) failed before any check ran. `hooks-rt/gpa-hook.js` loads its library from `process.env.GPA_PACKAGE || path.join(__dirname, "..")` (line 31). With `GPA_PACKAGE` unset, it looked for `~/gpa-hooktest/dist/lib/chain.js`, which does not exist, so Node threw MODULE_NOT_FOUND and Git aborted the clone. The task sets `GPA_PACKAGE` for the prototype runs but not for these two.
- Run 2 (prototype, GitHub) failed at DNS: `Could not resolve host: github.com`.
- Run 4 (prototype, moved tag) ran in full.

### Run 1: new hook, honest clone (GitHub)

real 101.109  user 0.015  sys 0.015
exit=128

stderr:
```
Cloning into 'n1'...
node:internal/modules/cjs/loader:1503
  throw err;
  ^

Error: Cannot find module 'C:\Users\isine\gpa-hooktest\dist\lib\chain.js'
Require stack:
- C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js
- C:\Users\isine\gpa-hooktest\hooks-rt\reference-transaction
    at Module._resolveFilename (node:internal/modules/cjs/loader:1500:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1071:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1095:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1116:12)
    at Module._load (node:internal/modules/cjs/loader:1285:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.require (node:internal/modules/cjs/loader:1600:12)
    at require (node:internal/modules/helpers:153:16)
    at Object.<anonymous> (C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js:32:15)
    at Module._compile (node:internal/modules/cjs/loader:1854:14) {
  code: 'MODULE_NOT_FOUND',
  requireStack: [
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\gpa-hook.js',
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\reference-transaction'
  ]
}

Node.js v24.16.0
node:internal/modules/cjs/loader:1503
  throw err;
  ^

Error: Cannot find module 'C:\Users\isine\gpa-hooktest\dist\lib\chain.js'
Require stack:
- C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js
- C:\Users\isine\gpa-hooktest\hooks-rt\reference-transaction
    at Module._resolveFilename (node:internal/modules/cjs/loader:1500:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1071:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1095:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1116:12)
    at Module._load (node:internal/modules/cjs/loader:1285:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.require (node:internal/modules/cjs/loader:1600:12)
    at require (node:internal/modules/helpers:153:16)
    at Object.<anonymous> (C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js:32:15)
    at Module._compile (node:internal/modules/cjs/loader:1854:14) {
  code: 'MODULE_NOT_FOUND',
  requireStack: [
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\gpa-hook.js',
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\reference-transaction'
  ]
}

Node.js v24.16.0
fatal: in 'preparing' phase, update aborted by the reference-transaction hook
```
stdout: (empty)

Most of the 101 s went to the fetch from GitHub; the hook crashed as soon as it started. Network access was poor at that moment, and run 2 lost DNS straight afterwards. That cause is my inference; nothing logged it directly.

### Run 2: prototype hook, honest clone (GitHub)

real 12.272  user 0.015  sys 0.015
exit=128

stderr:
```
Cloning into 'o1'...
fatal: unable to access 'https://github.com/EpaphrasSam/git-provenance-anchor.git/': Could not resolve host: github.com
```
stdout: (empty)

### Run 3: new hook, moved tag (fake.git)

real 0.641  user 0.015  sys 0.000
exit=128

stderr:
```
Cloning into 'n2'...
done.
node:internal/modules/cjs/loader:1503
  throw err;
  ^

Error: Cannot find module 'C:\Users\isine\gpa-hooktest\dist\lib\chain.js'
Require stack:
- C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js
- C:\Users\isine\gpa-hooktest\hooks-rt\reference-transaction
    at Module._resolveFilename (node:internal/modules/cjs/loader:1500:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1071:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1095:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1116:12)
    at Module._load (node:internal/modules/cjs/loader:1285:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.require (node:internal/modules/cjs/loader:1600:12)
    at require (node:internal/modules/helpers:153:16)
    at Object.<anonymous> (C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js:32:15)
    at Module._compile (node:internal/modules/cjs/loader:1854:14) {
  code: 'MODULE_NOT_FOUND',
  requireStack: [
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\gpa-hook.js',
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\reference-transaction'
  ]
}

Node.js v24.16.0
node:internal/modules/cjs/loader:1503
  throw err;
  ^

Error: Cannot find module 'C:\Users\isine\gpa-hooktest\dist\lib\chain.js'
Require stack:
- C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js
- C:\Users\isine\gpa-hooktest\hooks-rt\reference-transaction
    at Module._resolveFilename (node:internal/modules/cjs/loader:1500:15)
    at wrapResolveFilename (node:internal/modules/cjs/loader:1071:27)
    at defaultResolveImplForCJSLoading (node:internal/modules/cjs/loader:1095:10)
    at resolveForCJSWithHooks (node:internal/modules/cjs/loader:1116:12)
    at Module._load (node:internal/modules/cjs/loader:1285:25)
    at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
    at Module.require (node:internal/modules/cjs/loader:1600:12)
    at require (node:internal/modules/helpers:153:16)
    at Object.<anonymous> (C:\Users\isine\gpa-hooktest\hooks-rt\gpa-hook.js:32:15)
    at Module._compile (node:internal/modules/cjs/loader:1854:14) {
  code: 'MODULE_NOT_FOUND',
  requireStack: [
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\gpa-hook.js',
    'C:\\Users\\isine\\gpa-hooktest\\hooks-rt\\reference-transaction'
  ]
}

Node.js v24.16.0
fatal: in 'preparing' phase, update aborted by the reference-transaction hook
```
stdout: (empty)

### Run 4: prototype hook, moved tag (fake.git)

real 39.869  user 0.015  sys 0.015
exit=128

stderr:
```
Cloning into 'o2'...
done.
gpa: warning: release record not readable within 20 s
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
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```
stdout: (empty)

The prototype waited its full 20 s for the release record, warned, and then checked anyway. It refused v2.0.1 on all three networks.

## Task B, supplementary pass (not in the task)

Because runs 1 to 3 gave no timings, I ran all four again straight away, in the same order and with `GPA_DEBUG=1`. The only change: I set `GPA_PACKAGE="$R"` on the new-hook runs too, so they load the 2.1.0 build from the repo. It's still a measurement, with no code or config changes.

### S1: new hook, honest clone (GitHub)

real 21.769  user 0.031  sys 0.000
exit=0

stderr:
```
Cloning into 'n1'...
gpa[debug +43 ms] exit 0
gpa[debug +282 ms] prepared: 13 tag(s), networks arbitrumOne, opMainnet, zkSyncEra
gpa[debug +284 ms] repeat-call cache: miss
gpa[debug +980 ms] binding lookup: none in 617 ms
gpa: project 0xd5a2d84a... read from the tags' manifest (trust on first use)
gpa[debug +1422 ms] v0.1.0-m1 on opMainnet: none in 217 ms
gpa[debug +1423 ms] v0.2.0-m2 on opMainnet: none in 218 ms
gpa[debug +1423 ms] v0.3.0-m3 on opMainnet: none in 218 ms
gpa[debug +1423 ms] v0.4.0-m4 on opMainnet: ok in 217 ms
gpa[debug +1505 ms] v0.1.0-m1 on arbitrumOne: none in 300 ms
gpa[debug +1505 ms] v0.2.0-m2 on arbitrumOne: none in 300 ms
gpa[debug +1505 ms] v0.3.0-m3 on arbitrumOne: none in 300 ms
gpa[debug +1506 ms] v0.4.0-m4 on arbitrumOne: ok in 301 ms
gpa[debug +1554 ms] v0.1.0-m1 on zkSyncEra: none in 349 ms
gpa[debug +1554 ms] v0.2.0-m2 on zkSyncEra: none in 349 ms
gpa[debug +1554 ms] v0.3.0-m3 on zkSyncEra: none in 349 ms
gpa[debug +1554 ms] v0.4.0-m4 on zkSyncEra: ok in 348 ms
gpa[debug +1556 ms] v2.0.1 on arbitrumOne: ok in 350 ms
gpa[debug +1580 ms] v1.0.0 on arbitrumOne: ok in 374 ms
gpa[debug +1580 ms] v2.0.0 on arbitrumOne: ok in 374 ms
gpa[debug +1604 ms] v0.5.0 on arbitrumOne: none in 398 ms
gpa[debug +1604 ms] v0.5.1 on arbitrumOne: none in 398 ms
gpa[debug +1604 ms] v0.5.2 on arbitrumOne: none in 398 ms
gpa[debug +1604 ms] v0.5.3 on arbitrumOne: ok in 398 ms
gpa[debug +1744 ms] v0.5.0 on opMainnet: none in 538 ms
gpa[debug +1744 ms] v0.5.1 on opMainnet: none in 538 ms
gpa[debug +1744 ms] v0.5.2 on opMainnet: none in 538 ms
gpa[debug +1744 ms] v0.5.3 on opMainnet: ok in 538 ms
gpa[debug +1746 ms] v1.0.0 on opMainnet: none in 540 ms
gpa[debug +1746 ms] v2.0.0 on opMainnet: ok in 540 ms
gpa[debug +1747 ms] v2.0.1 on opMainnet: ok in 541 ms
gpa[debug +1784 ms] v2.0.1 on zkSyncEra: ok in 578 ms
gpa[debug +1818 ms] v1.0.0 on zkSyncEra: none in 612 ms
gpa[debug +1818 ms] v2.0.0 on zkSyncEra: ok in 612 ms
gpa[debug +1826 ms] v0.5.0 on zkSyncEra: none in 620 ms
gpa[debug +1826 ms] v0.5.1 on zkSyncEra: none in 620 ms
gpa[debug +1826 ms] v0.5.2 on zkSyncEra: none in 620 ms
gpa[debug +1826 ms] v0.5.3 on zkSyncEra: ok in 620 ms
gpa[debug +3117 ms] first revision of v0.5.4 on opMainnet: found in 1371 ms
gpa[debug +3117 ms] first revision of v1.0.1 on opMainnet: found in 1371 ms
gpa[debug +3117 ms] v0.5.4 on opMainnet: ok in 1911 ms
gpa[debug +3117 ms] v1.0.1 on opMainnet: ok in 1911 ms
gpa[debug +5111 ms] first revision of v0.5.4 on zkSyncEra: found in 3293 ms
gpa[debug +5111 ms] first revision of v1.0.1 on zkSyncEra: found in 3293 ms
gpa[debug +5111 ms] v0.5.4 on zkSyncEra: ok in 3905 ms
gpa[debug +5111 ms] v1.0.1 on zkSyncEra: ok in 3905 ms
gpa[debug +5113 ms] first revision of v0.5.4 on arbitrumOne: found in 3534 ms
gpa[debug +5113 ms] first revision of v1.0.1 on arbitrumOne: found in 3533 ms
gpa[debug +5113 ms] v0.5.4 on arbitrumOne: ok in 3907 ms
gpa[debug +5113 ms] v1.0.1 on arbitrumOne: ok in 3907 ms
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
gpa[debug +5635 ms] exit 0
gpa[debug +53 ms] exit 0
gpa[debug +247 ms] prepared: 13 tag(s), networks arbitrumOne, opMainnet, zkSyncEra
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
gpa[debug +249 ms] repeat-call cache: hit
gpa[debug +249 ms] exit 0
gpa[debug +45 ms] exit 0
gpa[debug +88 ms] exit 0
gpa[debug +88 ms] exit 0
gpa[debug +38 ms] exit 0
gpa[debug +91 ms] exit 0
gpa[debug +84 ms] exit 0
gpa[debug +45 ms] exit 0
gpa[debug +83 ms] exit 0
gpa[debug +95 ms] exit 0
```
stdout: (empty)

### S2: prototype hook, honest clone (GitHub)

real 20.031  user 0.031  sys 0.016
exit=0

stderr:
```
Cloning into 'o1'...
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
stdout: (empty)

### S3: new hook, moved tag (fake.git)

real 7.817  user 0.015  sys 0.015
exit=128

stderr:
```
Cloning into 'n2'...
done.
gpa[debug +49 ms] exit 0
gpa[debug +224 ms] prepared: 13 tag(s), networks arbitrumOne, opMainnet, zkSyncEra
gpa[debug +225 ms] repeat-call cache: miss
gpa[debug +970 ms] binding lookup: none in 655 ms
gpa: project 0xd5a2d84a... read from the tags' manifest (trust on first use)
gpa[debug +1406 ms] v0.1.0-m1 on opMainnet: none in 226 ms
gpa[debug +1406 ms] v0.2.0-m2 on opMainnet: none in 226 ms
gpa[debug +1406 ms] v0.3.0-m3 on opMainnet: none in 226 ms
gpa[debug +1406 ms] v0.4.0-m4 on opMainnet: ok in 226 ms
gpa[debug +1474 ms] v0.1.0-m1 on arbitrumOne: none in 295 ms
gpa[debug +1474 ms] v0.2.0-m2 on arbitrumOne: none in 294 ms
gpa[debug +1474 ms] v0.3.0-m3 on arbitrumOne: none in 294 ms
gpa[debug +1474 ms] v0.4.0-m4 on arbitrumOne: ok in 294 ms
gpa[debug +1517 ms] v0.1.0-m1 on zkSyncEra: none in 337 ms
gpa[debug +1517 ms] v0.2.0-m2 on zkSyncEra: none in 337 ms
gpa[debug +1517 ms] v0.3.0-m3 on zkSyncEra: none in 337 ms
gpa[debug +1517 ms] v0.4.0-m4 on zkSyncEra: ok in 337 ms
gpa[debug +1623 ms] v0.5.0 on arbitrumOne: none in 443 ms
gpa[debug +1623 ms] v0.5.1 on arbitrumOne: none in 442 ms
gpa[debug +1623 ms] v0.5.2 on arbitrumOne: none in 442 ms
gpa[debug +1623 ms] v0.5.3 on arbitrumOne: ok in 442 ms
gpa[debug +1637 ms] v2.0.1 on arbitrumOne: moved in 455 ms
gpa[debug +1641 ms] v1.0.0 on arbitrumOne: ok in 459 ms
gpa[debug +1641 ms] v2.0.0 on arbitrumOne: ok in 459 ms
gpa[debug +1734 ms] v2.0.1 on opMainnet: moved in 552 ms
gpa[debug +1739 ms] v0.5.0 on opMainnet: none in 558 ms
gpa[debug +1739 ms] v0.5.1 on opMainnet: none in 558 ms
gpa[debug +1739 ms] v0.5.2 on opMainnet: none in 558 ms
gpa[debug +1739 ms] v0.5.3 on opMainnet: ok in 558 ms
gpa[debug +1740 ms] v1.0.0 on opMainnet: none in 558 ms
gpa[debug +1740 ms] v2.0.0 on opMainnet: ok in 558 ms
gpa[debug +1802 ms] v2.0.1 on zkSyncEra: moved in 620 ms
gpa[debug +1836 ms] v0.5.0 on zkSyncEra: none in 655 ms
gpa[debug +1836 ms] v0.5.1 on zkSyncEra: none in 655 ms
gpa[debug +1836 ms] v0.5.2 on zkSyncEra: none in 655 ms
gpa[debug +1836 ms] v0.5.3 on zkSyncEra: ok in 655 ms
gpa[debug +1858 ms] v1.0.0 on zkSyncEra: none in 676 ms
gpa[debug +1858 ms] v2.0.0 on zkSyncEra: ok in 676 ms
gpa[debug +3050 ms] first revision of v0.5.4 on opMainnet: found in 1310 ms
gpa[debug +3050 ms] first revision of v1.0.1 on opMainnet: found in 1310 ms
gpa[debug +3050 ms] v0.5.4 on opMainnet: ok in 1868 ms
gpa[debug +3050 ms] v1.0.1 on opMainnet: ok in 1868 ms
gpa[debug +5166 ms] first revision of v0.5.4 on zkSyncEra: found in 3308 ms
gpa[debug +5166 ms] first revision of v1.0.1 on zkSyncEra: found in 3308 ms
gpa[debug +5166 ms] v0.5.4 on zkSyncEra: ok in 3984 ms
gpa[debug +5166 ms] v1.0.1 on zkSyncEra: ok in 3984 ms
gpa[debug +5327 ms] first revision of v0.5.4 on arbitrumOne: found in 3687 ms
gpa[debug +5327 ms] first revision of v1.0.1 on arbitrumOne: found in 3687 ms
gpa[debug +5327 ms] v0.5.4 on arbitrumOne: ok in 4146 ms
gpa[debug +5327 ms] v1.0.1 on arbitrumOne: ok in 4145 ms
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
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
gpa[debug +5864 ms] exit 1
gpa[debug +43 ms] exit 0
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```
stdout: (empty)

### S4: prototype hook, moved tag (fake.git)

real 7.838  user 0.047  sys 0.000
exit=128

stderr:
```
Cloning into 'o2'...
done.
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
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```
stdout: (empty)

## What the numbers show

| Run | Hook | Source | Time | Exit | Verdict |
|---|---|---|---|---|---|
| 1 | 2.1.0 | GitHub | 101.1 s | 128 | hook crashed (MODULE_NOT_FOUND) |
| 2 | prototype | GitHub | 12.3 s | 128 | DNS failure, no check ran |
| 3 | 2.1.0 | fake.git | 0.6 s | 128 | hook crashed (MODULE_NOT_FOUND) |
| 4 | prototype | fake.git | 39.9 s | 128 | v2.0.1 refused on 3 networks, after a 20 s record timeout |
| S1 | 2.1.0 | GitHub | 21.8 s | 0 | 13 tags pass (v1.0.0 on 1 of 3 networks) |
| S2 | prototype | GitHub | 20.0 s | 0 | same verdicts |
| S3 | 2.1.0 | fake.git | 7.8 s | 128 | v2.0.1 refused on 3 networks |
| S4 | prototype | fake.git | 7.8 s | 128 | same verdicts |

In S1 the hook's own check finished at +5635 ms, so the other 16 s of the 21.8 s clone was Git fetching from GitHub. The prototype took about as long overall (20.0 s). On the local fake.git, both hooks took 7.8 s, and the 2.1.0 check accounts for about 5.9 s of that.

Inside the 2.1.0 check the timeline is roughly:

- 0 to 0.3 s: Node starts and reads the incoming tags.
- 0.3 to 1.0 s: binding lookup (none found, about 0.6 s).
- 1.0 to 1.9 s: per-tag record reads on the three networks, run in parallel, each 0.2 to 0.7 s.
- 1.9 to 5.3 s: the `first revision of` lookups for v0.5.4 and v1.0.1. They take 1.3 s on OP Mainnet and about 3.3 to 3.7 s on zkSync Era and Arbitrum One. This is the slowest step, and it alone sets the end time of the check.

The second hook call in each clone hit the repeat-call cache and finished in about 0.25 s, and the remaining calls exited in under 0.1 s.

The 2.1.0 hook did not run slower than the prototype in any run where both completed. The earlier 11 s prototype figure did not reproduce today: the same clone took 20.0 s in S2. The endpoint stalls in Task A, the DNS failure in run 2 and the 20 s record timeout in run 4 all point to the network varying a lot over the session.
