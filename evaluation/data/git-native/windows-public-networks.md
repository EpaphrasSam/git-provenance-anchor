# Git-native check on the public networks

Read-only. No transaction was sent. No key was read.

## 1. Versions

- Git 2.54.0.windows.1
- Node v24.16.0
- Hook package: `git-provenance-anchor` in the thesis folder, `dist` already built. That folder was not modified.

`fake.git` is a mirror with `v2.0.1` moved onto `v2.0.0`. Both resolve to `5acdeb86ce7cdc4b9ad578bcdeec13172230a013`.

## 2. Task 1

The first three runs, before the speed changes, did not pass. Times are the bash `time` readings.

| Run | test1 | test1 exit | test2 | test2 exit |
|---|---|---|---|---|
| 1 | 25.345 s | 0, folder kept | 10.909 s | 128, no folder |
| 2 | 24.980 s | 0, folder kept | 15.365 s | 128, no folder |
| 3 | 24.471 s | 0, folder kept | 10.312 s | 128, no folder |

test1 did print a line for all 13 tags, and `v1.0.0` said `matches its release record on 1 of 3 networks`. test2 did not refuse `v2.0.1` on OP Mainnet. Every tag on that network failed first with:

```
could not read opMainnet (server response 413 Request Entity Too Large (request={  }, response={  }, error=null, info={ "reque)
```

`v2.0.1` was then refused only on Arbitrum and zkSync Era. The lines were printed twice per successful clone, because Git calls the hook again for the same tags.

The three runs after the changes in section 4 are the ones that meet the pass line. Times are wall clock around `git clone`.

| Run | test1 | test1 exit | test2 | test2 exit |
|---|---|---|---|---|
| 1 | 10.875 s | 0, folder kept | 5.496 s | 128, no folder |
| 2 | 10.472 s | 0, folder kept | 5.419 s | 128, no folder |
| 3 | 10.765 s | 0, folder kept | 5.566 s | 128, no folder |

Full `gpa:` lines from run 1 of that set.

test1:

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

test2:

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
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on opMainnet: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
gpa: 1 tag(s) do not match the release record; Git will not write these refs
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```

## 3. Task 2

`which go` and `which cargo` printed nothing. Those two were skipped. No Go or Cargo binary turned up in the usual install paths either.

| Tool | Version | Command | Hook ran | Error |
|---|---|---|---|---|
| plain git | 2.54.0.windows.1 | `git clone -q https://github.com/pallets/markupsafe.git m` | yes | none |
| npm, git URL | npm 11.13.0 | `npm init -y` then `npm install --no-audit --no-fund git+https://github.com/sindresorhus/is-plain-obj.git#v4.1.0` | yes | `npm warn Unknown env config "devdir"` |
| npm, GitHub shorthand | npm 11.13.0 | `npm install --no-audit --no-fund github:sindresorhus/is-plain-obj#v4.1.0` | yes | same npm warning |
| pip | pip 26.1.2 (Python 3.14) | `pip download --no-deps -d out git+https://github.com/pallets/markupsafe.git@3.0.2` | yes | notice that pip 26.3 is available. Download succeeded |
| Go, default proxy | not installed | not run | | |
| Go, direct | not installed | not run | | |
| Cargo, default | not installed | not run | | |
| Cargo, git CLI | not installed | not run | | |

The logging hook records the state Git passes in. Plain git, both npm installs, and pip all produced `preparing`, `prepared`, and `committed` lines. Pip's clone also logged those states from its temporary build directory (`/tmp/pip-req-build-bkfpzzp1`), including two `aborted` lines followed by `prepared` and `committed`. The download still finished.

`GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0`, and `GIT_CONFIG_VALUE_0` were unset afterwards.

## 4. Task 3

Needed. The first test1 runs were about 25 seconds, and one test2 run was 15.365 seconds.

What was slow, from the first runs:

- ethers was sending one JSON-RPC batch per network (`batchMaxCount` 20). OP Mainnet answered `413 Request Entity Too Large` for every tag, so that network never gave a verdict.
- Finding the first revision still did a binary search of `getBlock` from the deployment block to the chain tip, one block at a time.
- Each tag started its own `git` process for the tree hash and, again, for the manifest.
- Git calls the hook more than once on one clone. A second pass repeated the chain read. With a 20 second cache, a later clone of the same tags could skip the chain entirely (one test2 came back in 1.176 seconds for that reason).

Changes, decision rules left as they were:

- Batch at most 4 calls, and flush after 1 ms, so OP accepts the request. Calls made together are still batched.
- The block search uses the chain's own timestamps to jump, then checks a short range. Block timestamps and the tip block are reused.
- The event walk starts at 2,000 blocks behind that point instead of 50,000, and keeps walking backwards until revision 1 appears.
- One `git rev-parse` for every tag tree. One `git cat-file --batch` for the manifests. The three network binding reads run together.
- A second hook call with the same tag list, within 4 seconds, repeats the decision it already printed instead of reading the chain again. A result that contains `could not read` is not saved, so a failed read is tried again. The window is 4 seconds so the next measured clone still reads the chain.

After the first of those changes, test1 was 11.901 s, 36.812 s, 11.431 s and test2 was 10.206 s, 9.341 s, 1.176 s. The 36 second clone had the same verdicts as the fast ones and no error line. The 1.176 second clone was the 20 second cache. That set was not under 15 seconds on every run.

After the shorter walk, the single `cat-file`, and the 4 second window, the table in section 2 is the full rerun. All six are under 15 seconds. `v2.0.1` is refused on all three networks. No `could not read` line.

## 5. What looked wrong

Copied from the runs.

First test1, every tag, OP Mainnet:

```
gpa: v0.1.0-m1: could not read opMainnet (server response 413 Request Entity Too Large (request={  }, response={  }, error=null, info={ "reque)
```

The same text was printed for all 13 tags, and the whole block was printed twice. `v2.0.1` on that test2 was only:

```
gpa: v2.0.1: REFUSED on arbitrumOne: tag points to a tree that is not the recorded one
gpa: v2.0.1: REFUSED on zkSyncEra: tag points to a tree that is not the recorded one
```

Git's own refusal line, on every refused clone:

```
fatal: in 'prepared' phase, update aborted by the reference-transaction hook
```

On the passing runs the `gpa:` block is still printed twice. That is the second hook call repeating the saved lines. `v1.0.0` remains `matches its release record on 1 of 3 networks`. `v1.0.1` matches with no network count, so all three networks agreed.

npm, on both installs:

```
npm warn Unknown env config "devdir". This will stop working in the next major version of npm. See `npm help npmrc` for supported config options.
```

pip:

```
[notice] A new release of pip is available: 26.1.2 -> 26.3
[notice] To update, run: C:\Users\isine\AppData\Local\Python\pythoncore-3.14-64\python.exe -m pip install --upgrade pip
```
