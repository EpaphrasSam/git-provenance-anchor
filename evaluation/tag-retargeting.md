# Tag retargeting detected by re-verification

This is Chapter 3 functional validation test 4 (the tj-actions pattern). The same
attack, with the recording job then running on the moved tag, is in
`gittuf-comparison.md` (S1, S9, S9b).

## On the production networks with the published 2.1.1

Run with the published `git-provenance-anchor` 2.1.1 (npm) in a fresh clone of this
repository, against the records on Arbitrum One, OP Mainnet and zkSync Era. The tag
was moved locally only; nothing was pushed. Full output:
`data/tag-retargeting-2.1.1.txt`.

| Run | Change before the run | Exit | `v2.1.1` on all three networks | Wall clock |
| --- | --- | --- | --- | --- |
| Baseline | none | 0 (`pass`) | `ok` | 163.7 s |
| Moved | `git tag -f v2.1.1 v2.1.0` | 1 (`fail`) | `moved` (current `661a28bb…`, recorded `0846882c…`) | 175.4 s |
| Restored | `git tag -f v2.1.1 663e2a21…` | 0 (`pass`) | `ok` | 169.1 s |

Every other tag line was the same in all three runs. `v1.0.0` is recorded on
Arbitrum One only, so OP Mainnet and zkSync Era report `missing_anchor` for it,
which does not fail a run. The OP Mainnet snapshot of `main` is `ok` in every run
(1 recorded snapshot in the branch history); Arbitrum One and zkSync Era hold no
snapshot of `main` and report `missing_anchor`.

Most of each run is reading the networks' event logs through public endpoints.

## Earlier run on the test networks

Run against the testnet records for tag `v0.4.0-m4`, with the 0.4.0 milestone CLI.

## What is being tested

An attacker who can force-update a Git tag can point a previously released name
at a different commit. Consumers who trust the tag name then receive different
code. The on-chain anchor still holds the original tree hash, so comparing the
tag's *current* tree to the anchored value should flag the move.

`gpa reverify` walks every anchored reference on each network, recomputes
`git rev-parse <ref>^{tree}` in the local repository, and reports `moved` when
the hashes disagree. No transaction is sent; the check is read-only.

## Method

1. Confirm baseline: `gpa reverify` reports `ok` for `v0.4.0-m4` on Arbitrum
   Sepolia, OP Sepolia, and zkSync Sepolia (anchored tree `bfc4700b…`).
2. Locally retarget the tag only — no push to origin:
   `git tag -f v0.4.0-m4 ae0ba8d`
   New tree: `f28f459e08dcd3f9eaca646153e5e215601cd8b8`.
3. Run
   `gpa reverify --network arbitrumSepolia --network opSepolia --network zkSyncSepolia`.
4. Restore the tag from origin: `git fetch origin tag v0.4.0-m4 --force`.
5. Re-run reverify and confirm `v0.4.0-m4` is `ok` again.

## Observed

### Baseline (honest tag)

| Network | `v0.4.0-m4` | current = anchored |
| --- | --- | --- |
| Arbitrum Sepolia | `ok` | `bfc4700b1f0376c4a19722440a3c132fea20681b` |
| OP Sepolia | `ok` | `bfc4700b1f0376c4a19722440a3c132fea20681b` |
| zkSync Sepolia | `ok` | `bfc4700b1f0376c4a19722440a3c132fea20681b` |

### After local force-move

```
status: fail
arbitrumSepolia TAG v0.4.0-m4: moved
  current=f28f459e08dcd3f9eaca646153e5e215601cd8b8
  anchored=bfc4700b1f0376c4a19722440a3c132fea20681b
opSepolia TAG v0.4.0-m4: moved
  current=f28f459e08dcd3f9eaca646153e5e215601cd8b8
  anchored=bfc4700b1f0376c4a19722440a3c132fea20681b
zkSyncSepolia TAG v0.4.0-m4: moved
  current=f28f459e08dcd3f9eaca646153e5e215601cd8b8
  anchored=bfc4700b1f0376c4a19722440a3c132fea20681b
```

Unaffected tags (`v0.1.0-m1` … `v0.3.0-m3`) stayed `ok` on every network that listed them.

### After restore from origin

```
status: pass
opSepolia TAG v0.4.0-m4: ok
  current=bfc4700b1f0376c4a19722440a3c132fea20681b
  anchored=bfc4700b1f0376c4a19722440a3c132fea20681b
```

(Arbitrum and zkSync restored identically; tag ref fetched from origin.)

## Result

Re-verification detects the tj-actions-style tag retarget on all three live
deployments. The on-chain record did not change; the local tag did. That
mismatch is exactly the detective control Chapter 3 describes: prevention of a
force-push is a hosting-platform concern, while detection is what this system
contributes.

Reproduce:

```bash
gpa reverify --network arbitrumSepolia --network opSepolia --network zkSyncSepolia
git tag -f v0.4.0-m4 <other-commit-with-different-tree>
gpa reverify --network arbitrumSepolia --network opSepolia --network zkSyncSepolia
git fetch origin tag v0.4.0-m4 --force
```
