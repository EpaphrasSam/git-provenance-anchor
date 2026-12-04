# Batch 2 report

Git Bash on this machine, three public networks, read only. No transaction was sent. Nothing was committed, pushed, tagged or published. `git-provenance-anchor` was not modified.

Elapsed times are wall-clock milliseconds around each command (`Date.now` before and after). The shell `time` builtin was not used, because in this Git Bash it mixes its own output into the command output.

`PID=0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e`

`REPO=https://github.com/EpaphrasSam/git-provenance-anchor`

## Windows fix

One change, in `git-native-prototype/post-checkout`, then copied to `~/gpa-hooktest/hooks/post-checkout`.

Git for Windows rewrites an argument that contains `"/.something"` before it starts a Windows `node.exe`. The manifest line was:

`node -e 'try{console.log(require(process.cwd()+"/.provenance-manifest.json").projectId||"")}catch{}'`

Node then tried to load `C:\Users\isine\gpa-hooktest\hidC:/Program Files/Git/.provenance-manifest.json`, the read came back empty, and the hook exited before `gpa reverify`. The same line with `MSYS_NO_PATHCONV=1` in front of `node` prints the project id. That is the only edit. What the hook accepts or refuses is unchanged.

The first Task B clone below is the run before that edit. The second is the same clone after it.

`git config --get-urlmatch` still prints `fatal: invalid URL scheme name or missing '://' suffix` when `origin` is a local path (`C:/Users/isine/gpa-hooktest/hidden.git`). The script carries on. That message is from Git, and it is not specific to this Windows path conversion, so that line was left as written.

## Task A: release archives through gpa-download

Work directory `~/gpa-hooktest/arch`.

### 1. Genuine v2.0.1 archive

```
bash ../bin/gpa-download "$REPO/archive/refs/tags/v2.0.1.tar.gz" --tag v2.0.1 --project $PID $NETS -o honest.tar.gz
```

13692 ms, exit 0.

```
gpa-download: v2.0.1 archive matches its release record; saved to honest.tar.gz
```

`ls` showed `honest.tar.gz`.

### 2. Tampered copies, served with file://

`changed.tar.gz` has `tampered` appended to `README.md`. `added.tar.gz` has an extra `extra.sh`.

Changed, 9447 ms, exit 1. `got-changed.tar.gz` was not saved.

```
  status: fail
  project: 0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e
  tag: v2.0.1
  computed: 79086d533d0483e660a9614dadf615f7459f9206
  arbitrumOne: rev=1 treeMatch=false tree=0x000000000000000000000000ecd2d38017689efe3cedf01159a9b8032d06d521
  opMainnet: rev=1 treeMatch=false tree=0x000000000000000000000000ecd2d38017689efe3cedf01159a9b8032d06d521
  zkSyncEra: rev=1 treeMatch=false tree=0x000000000000000000000000ecd2d38017689efe3cedf01159a9b8032d06d521
  Artifact tree hash does not match any on-chain anchor (undeclared extras or content mismatch)
gpa-download: REFUSED, v2.0.1 archive does not match its release record; nothing saved
```

Added, 8491 ms, exit 1. `got-added.tar.gz` was not saved.

```
  status: fail
  project: 0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e
  tag: v2.0.1
  computed: 56c8fdf18c2dde428fade27c3a044e13544eaf8d
  arbitrumOne: rev=1 treeMatch=false tree=0x000000000000000000000000ecd2d38017689efe3cedf01159a9b8032d06d521
  opMainnet: rev=1 treeMatch=false tree=0x000000000000000000000000ecd2d38017689efe3cedf01159a9b8032d06d521
  zkSyncEra: rev=1 treeMatch=false tree=0x000000000000000000000000ecd2d38017689efe3cedf01159a9b8032d06d521
  Artifact tree hash does not match any on-chain anchor (undeclared extras or content mismatch)
gpa-download: REFUSED, v2.0.1 archive does not match its release record; nothing saved
```

### 3. Genuine v1.0.0 archive

```
bash ../bin/gpa-download "$REPO/archive/refs/tags/v1.0.0.tar.gz" --tag v1.0.0 --project $PID $NETS -o v100.tar.gz
```

3901 ms, exit 1. `v100.tar.gz` was not saved.

```
  status: fail
  project: 0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e
  tag: v1.0.0
  computed: ea18f02330eb7afc1c70907f5dda957b33ab1626
  arbitrumOne: rev=1 treeMatch=true tree=0x000000000000000000000000ea18f02330eb7afc1c70907f5dda957b33ab1626
  opMainnet: no anchor
  zkSyncEra: no anchor
  Missing anchor on configured network(s): opMainnet, zkSyncEra
gpa-download: REFUSED, v1.0.0 archive does not match its release record; nothing saved
```

The archive tree matches the Arbitrum record. OP Mainnet and zkSync Era have no anchor for this tag, and `gpa verify` treats that as failure, so `gpa-download` refuses a genuine archive.

Final `ls` in `arch`: `added`, `added.tar.gz`, `changed`, `changed.tar.gz`, `honest.tar.gz`, `src.tar.gz`, `x`. No `got-changed.tar.gz`, `got-added.tar.gz` or `v100.tar.gz`.

## Task B: a hidden release

```
git clone -q --mirror "$REPO.git" hidden.git && git -C hidden.git tag -d v2.0.1
```

```
Deleted tag 'v2.0.1' (was 720bed3)
```

### Before the post-checkout fix

Both hooks, 9297 ms, exit 0. The clone was kept. There was no `recorded release(s) missing` line. The tag lines below were printed twice (Git calls `reference-transaction` twice; the second print is the cached decision).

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
fatal: invalid URL scheme name or missing '://' suffix
```

`reference-transaction` only (`hooks-refonly`), 9229 ms, exit 0. Same `gpa:` lines twice, including `v2.0.0` as the last tag. No fatal line, and no missing-release line.

### After the post-checkout fix

Same `hidden.git` (v2.0.1 already deleted). Both hooks:

```
git $H clone hidden.git hid
```

260630 ms, exit 0. The directory was kept. Same `gpa:` lines twice as above, then:

```
fatal: invalid URL scheme name or missing '://' suffix
gpa: recorded release(s) missing from this clone: v2.0.1
```

`reference-transaction` only, 11292 ms, exit 0. Same `gpa:` lines twice. No missing-release line, which is what that folder is for: it has no `post-checkout`.

The extra time with both hooks is `post-checkout` running `gpa reverify`. About 261 s against about 11 s without it.

## Task C: per-clone setup with git gpa-clone

```
PATH="$PWD/bin:$PATH" git -c gpa.network=arbitrumOne -c gpa.network=opMainnet -c gpa.network=zkSyncEra -c gpa.timeout=300 gpa-clone "$REPO.git" gc1
```

21709 ms, exit 0. No global Git setting. The `gpa:` lines were printed twice. They are the Task B list, plus `v2.0.1`:

```
gpa: v2.0.1: matches its release record
```

Inside `gc1`:

```
git config --local core.hooksPath
```

```
C:/Users/isine/gpa-hooktest/hooks
```

`v2.0.1` before the fetch: `720bed3fe54a0f8ae36e87bab4f251f9c8b21d01` (commit `23eff42e8c0a684f5b0cf37ceb74e090b7b72052`).

```
git fetch moved --tags --force
```

2151 ms, exit 128.

```
gpa: project 0xd5a2d84a... read from the tags' manifest (trust on first use)
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```

`v2.0.1` after the fetch is the same tag and the same commit. It is not `5acdeb86ce7cdc4b9ad578bcdeec13172230a013`.

## Task D: the check on the server side

`srv.git` is a bare clone. `core.hooksPath` points at `srvhooks`, where `pre-receive` is `git-gpa-hook.js`. `gpa.project` is pinned to the project id above.

Before the push, `v2.0.1` was `720bed3fe54a0f8ae36e87bab4f251f9c8b21d01` (commit `23eff42e8c0a684f5b0cf37ceb74e090b7b72052`).

Move, from `pusher`, after `git tag -f v2.0.1 v2.0.0`:

```
git push --force origin refs/tags/v2.0.1
```

1489 ms, exit 1.

```
remote: gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
remote: gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
remote: gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
remote: gpa: 1 tag(s) do not match the release record; Git will not write these refs
To C:/Users/isine/gpa-hooktest/srv.git
 ! [remote rejected] v2.0.1 -> v2.0.1 (pre-receive hook declined)
error: failed to push some refs to 'C:/Users/isine/gpa-hooktest/srv.git'
```

New tag:

```
git tag v9.9.9 && git push origin v9.9.9
```

1321 ms, exit 0.

```
remote: gpa: v9.9.9: warning, no release record for this tag
To C:/Users/isine/gpa-hooktest/srv.git
 * [new tag]         v9.9.9 -> v9.9.9
```

After both pushes, `git -C srv.git rev-parse v2.0.1` is still `720bed3fe54a0f8ae36e87bab4f251f9c8b21d01` (commit `23eff42e8c0a684f5b0cf37ceb74e090b7b72052`). `v9.9.9` is `f35890005715439d6bf8a0a890c0d22eb4d344ae`.

## What matched the expected results

- A1 saved, exit 0. A2 both refused, nothing saved, exit 1.
- A3 refused. The printed reason is a missing anchor on OP Mainnet and zkSync Era, with `treeMatch=true` on Arbitrum.
- B, after the Windows fix: clone exit 0, and `recorded release(s) missing from this clone: v2.0.1`. With the hook, 260630 ms. Without `post-checkout`, 11292 ms.
- C: clone exit 0 with the hooks path set on that clone only. The fetch that moves `v2.0.1` was refused (exit 128). Local `v2.0.1` stayed on `23eff42e8c0a684f5b0cf37ceb74e090b7b72052`.
- D: the push that moves `v2.0.1` was rejected (exit 1) and `srv.git` still has the original tag. `v9.9.9` was accepted (exit 0) with a warning.
