# Enforcing the record where code is fetched

The same comparison as `gpa verify`, run by Git itself. Git's `reference-transaction` hook sees
every ref Git is about to write, including during `git clone` and `git fetch`; a non-zero exit in
its `prepared` state makes Git refuse the whole update. `hooks/gpa-hook.js` compares each incoming
release tag's tree with its record on each network and exits non-zero if any network holds a
different tree, or a record that was rewritten. The same file runs on a server as `pre-receive`.
With `gpa.checkMissing=true`, `post-checkout` lists recorded releases a clone did not receive.
`gpa download` applies the
check to release archives. Git itself is not changed.

Scripts and full output: `data/git-native/` (`setup.sh`, `lib.sh`, `scen.sh`, `results.log`).
Public-network runs on Windows: `data/git-native/windows-public-networks.md`.

## Local bench

Linux, Git 2.43.0, Node 22, the published 2.1.1 package and its hooks, a Hardhat chain standing
in for the networks, a bare repository standing in for the forge. One project with two recorded releases, `v1.0.0` and `v2.0.0`. In
every scenario a user arrives after the attack, once with the check and once with plain Git.

| # | Scenario | Plain Git | With the check |
|---|---|---|---|
| G0 | No attack | gets release 2 | passes |
| G1 | v2.0.0 moved to a malicious commit (S1) | gets the payload | clone refused, nothing left on disk |
| G1b | As G1, malicious commit without a manifest | gets the payload | refused |
| G2 | v2.0.0 rolled back to the genuine v1.0.0 commit (S2) | gets release 1 as v2.0.0 | refused |
| G3 | v2.0.0 deleted on the forge (S3a) | no v2.0.0, no warning | clone succeeds; with `gpa.checkMissing=true` it warns that recorded v2.0.0 is missing |
| G6 | Repository replaced, attacker's manifest names a new project (S6b), no pin, no binding | gets the payload | passes with "no release record" warnings |
| G6 | As above, project pinned for the URL | gets the payload | refused |
| G8 | Unrecorded tag v3.0.0 added (S8) | gets it | warning; refused with `gpa.requireRecord=true` |
| G9 | Existing copy, tag moved, `git fetch --tags` | Git refuses to clobber the tag; with `--force` takes the payload | with `--force`: refused, local tag unchanged |
| G9b | As G9, malicious commit without a manifest | with `--force` takes the payload | refused (project saved at first clone) |
| G10 | Honest v3.0.0 recorded, then fetched | gets it | passes |
| G11 | Tag moved and the record forced with the recording key (S5b) | gets the payload | refused: superseded |
| G12 | Moving major tag v2 re-recorded on purpose | gets it | refused unless `gpa.allowMoved=v2` |
| GP | v1.0.0 recorded on one of two networks | n/a | passes, "on 1 of 2 networks"; refused with `gpa.requireAllNetworks=true`; refused if moved |
| GB0 | Repository URL bound on chain, no pin | gets release 2 | passes, project found from the binding |
| GB1b | URL bound; tag moved to a commit without a manifest | gets the payload | refused |
| GB6 | URL bound; repository replaced, attacker's manifest names a new project | gets the payload | refused |
| GBtake | Attacker claims the URL after the maintainer | n/a | registration reverts |
| GBsq | Repository that never opted in; attacker claims its URL first | gets it | refused: denial of service for users of the check; a pin overrides it |
| GN1 | No network reachable | n/a | refused; with `gpa.failClosed=false` a warning and the clone continues; one of two networks unreachable: the other decides; a repository that does not use the framework is not affected |
| GS | Server runs `pre-receive`; push moves v2.0.0 | n/a | push rejected; an honest recorded v3.0.0 is accepted |
| GA | Archives through `gpa download`, project found from the URL binding | n/a | genuine saved; changed file, added file, archive of the moved tag refused, nothing saved |
| GCARGO | Cargo with `net.git-fetch-with-cli` fetches a tag | gets it | honest passes; moved tag refused on every retry, build stops |
| GCLI | `gpa bind`, `gpa binding`, `gpa clone`, `gpa download`, `gpa hooks install --global`, packaged `pre-receive` | n/a | as the scenarios above |

## Public networks

Windows, Git for Windows 2.54.0, Node 24.16.0, Arbitrum One, OP Mainnet and zkSync Era through
their public endpoints, read only, against this repository's own records. Measured with the hook
before it was packaged into 2.1.0. The hook in 2.1.1 makes the same comparison with the same rules;
it adds a time limit for each network (below), which changes nothing while every network answers.
The thesis reports these runs as the 2.1.1 client's.

| Clone | Runs | Time | Result |
|---|---|---|---|
| github.com/EpaphrasSam/git-provenance-anchor, 13 release tags | 3 | 10.6, 11.1, 11.0 s | passes; v1.0.0 matches on 1 of 3 networks |
| Local mirror with v2.0.1 moved onto v2.0.0 | 3 | 5.4 to 5.6 s | refused on all three networks |

Second batch, same machine and networks (`data/git-native/windows-public-networks-2.md`),
measured with the prototype scripts that became `gpa download`, `gpa clone` and the packaged
hooks:

| Check | Time | Result |
|---|---|---|
| Genuine v2.0.1 archive from GitHub through `gpa-download` | 13.7 s | saved |
| Same archive with README.md changed | 9.4 s | refused, nothing saved |
| Same archive with an extra file added | 8.5 s | refused, nothing saved |
| Genuine v1.0.0 archive (recorded on Arbitrum One only) | 3.9 s | refused under the earlier rule that every network must hold the record; 2.1.0 passes it (rule tested in GP, not re-measured here) |
| Mirror with v2.0.1 deleted, both hooks | 260.6 s | clone kept; `recorded release(s) missing from this clone: v2.0.1` |
| Same, `reference-transaction` only | 11.3 s | clone kept; no missing-release line |
| `git gpa-clone`, then fetch of a mirror with v2.0.1 moved | | fetch refused on all three networks; local v2.0.1 unchanged |
| Server running `pre-receive`, force-push moving v2.0.1 | | rejected; a new unrecorded v9.9.9 accepted with a warning |

The missing-release check spent its time reading each network's event log from the deployment
block in fixed 50,000-block steps. 2.1.0 reads the log in widening ranges, shrinking only when an
endpoint refuses a range, and reads the networks in parallel; its default limit for that check is
60 s, after which it says it could not finish. The public time for 2.1.0 is not yet measured.

Third batch: the 2.1.0 commit itself (`data/git-native/windows-public-networks-3.md`). The test
suite gave 82 passes and one failure, the Windows-to-WSL Git comparison in `git-tree.test.ts`,
which timed out after 60 s waiting for WSL; that test covers the tree hash, which 2.1.0 does not
change.

| Check | Result |
|---|---|
| Listing the project's records from the event log | Arbitrum One 6.2 s (7 tags), zkSync Era 6.4 s (6 tags); OP Mainnet's public endpoint answered `-32016` (rate limit) after 49.1 s |
| Hidden-release clone, missing-release check on | 132 to 147 s; v2.0.1 named in two runs, the 60 s limit reached in one |
| Honest clone, missing-release check on | 138 to 387 s, the slowest just after OP's rate-limit errors; every tag judged, v1.0.0 on 1 of 3 networks |
| Clone with v2.0.1 moved | 25 to 28 s; refused on all three networks |
| All three endpoints unreachable | refused; with `gpa.failClosed=false`, warnings and the clone continues |
| OP Mainnet unreachable | passes; tags matched on 2 of 3 networks (v1.0.0 on 1) |
| `gpa download` | v2.0.1 saved; v1.0.0 saved, "recorded on 1 of 3 networks"; changed archive refused |
| `gpa binding`, `gpa clone` | not bound on all three; clone passes with its own `core.hooksPath` set |

The missing-release check made clones minutes long and, by reading whole event logs, ran into
OP Mainnet's rate limit, which then slowed the tag checks too (5.5 s before, 25 to 28 s here).
After this run the check is off by default (`gpa.checkMissing=true` turns it on), the hook no
longer reads the chain a second time after Git has written the tags, and listing the event log
backs off and goes one request at a time when an endpoint rate-limits it, rather than failing.
On the local bench a listing through an endpoint that rate-limits every third request now
completes; the public times for these changes are not yet measured.

A fourth batch (`data/git-native/windows-public-networks-4.md`) gave honest clones of 83 to 89 s and moved-tag refusals of about 25 s with the missing-release check
off, and OP Mainnet took 167 s to list the records. A fifth batch on the same commit with
`GPA_DEBUG=1` (`data/git-native/windows-public-networks-5.md`) separated the check from the
download:

| Clone | 2.1.0 hook | Prototype hook | Time in the check (2.1.0) |
|---|---|---|---|
| Honest, 13 release tags | 21.8 s | 20.0 s | 5.6 s |
| v2.0.1 moved | 7.8 s, refused on all three networks | 7.8 s, refused on all three | 5.9 s |

The rest of each clone was Git downloading from GitHub. The slowest steps inside the check were
the first-revision lookups for the two tags recorded more than once (v0.5.4 and v1.0.1): about
1.3 s on OP Mainnet and 3.3 to 3.7 s on Arbitrum One and zkSync Era. In the same session two
requests to Arbitrum One's public endpoint went unanswered for 12 s and 199 s, and one run could
not resolve github.com, so the wide spread across batches came from the public endpoints and the
connection, not the check. After this batch each network has its own limit (`gpa.networkTimeout`,
20 s by default): a network that stops answering counts as unreadable and the others decide,
instead of the whole check waiting for the overall limit and then refusing. Tested on the local
bench with an endpoint that accepts connections and never answers.

## Which tools run the hook

| Tool | Hook runs | Where measured |
|---|---|---|
| `git clone`, `git fetch` | yes | Windows and Linux |
| npm, git URL and GitHub shorthand | yes | Windows |
| pip, `git+https` | yes | Windows |
| Go, `GOPROXY=direct` | yes | Linux (Go 1.24.7) |
| Go, default proxy | no: modules come from proxy.golang.org as zip files, not through Git (not run) | |
| Cargo, default built-in Git library | no | Linux (Cargo 1.97.0) |
| Cargo, `net.git-fetch-with-cli = true` | yes; tags are written under `refs/remotes/origin/tags/`, which the hook treats as tags | Linux |

## Limits

- A hook can only refuse a whole ref update, so one refused tag stops the whole clone.
- The check runs only where Git's own command-line program writes refs, and only for users who
  installed it. A repository cannot install a hook on the machines that clone it.
- A brand-new release recorded with the recording key passes, as with `gpa verify` (S5c).
- A hidden release (G3) is reported after the clone, not refused: the ref hook never sees a tag
  the forge did not send, and only with `gpa.checkMissing=true`. Listing every recorded release
  needs each network's whole event log, the slowest read the framework makes: minutes on public
  endpoints, and enough requests to meet their rate limits.
- A URL binding is first come, first served (GBsq).
- When no network can be read, a release tag is refused by default, so an outage of the public endpoints
  of the networks stops clones of projects that use the framework until they answer, or until the
  user sets `gpa.failClosed=false` or `gpa.skip=true`.
