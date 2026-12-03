# Comparison with gittuf on a shared bench

Collected 2026-12-03 with `git-provenance-anchor` 2.0.1 and gittuf v0.18.0
(Git 2.43.0, Node 22). Local only: a bare repository stands in for the forge and
a Hardhat chain stands in for the Layer-2 networks. No live network.
Scripts and raw output: `data/gittuf-comparison/` (one `logs/<scenario>.txt` per run).

gittuf is the closest prior work: it adds a signed policy and a signed,
append-only reference state log (RSL) to the repository itself. This record runs
both systems against the same attacks on the same repository, so the difference
between them is measured rather than argued.

## Setup

One repository with two signed releases, `v1.0.0` and `v2.0.0`.

gittuf: a root key, a policy key and a maintainer key; a policy that lets only the
maintainer move `main` and `refs/tags/*`; one RSL entry for every branch and tag
update. Eight gittuf commands and three keys before the first protected push.

git-provenance-anchor: one manifest, one recording key allowlisted on the
registry, and one release record for each tag, written by the recording job.

Every scenario starts from the same saved forge, maintainer copy and chain state.
The consumer is a fresh clone, which is the position of a first-time user or a CI
runner. gittuf consumers run `gittuf clone` and `gittuf verify-ref`. Framework
consumers run a plain `git clone`, then `gpa reverify` (every recorded tag) and,
where relevant, `gpa verify` (one tag or one archive).

## Results

"Flags" means the check exits non-zero and names the problem.

| # | Scenario | gittuf | git-provenance-anchor |
| --- | --- | --- | --- |
| S0 | Control, no attack | passes | passes |
| S1 | Release tag moved to a malicious commit with a stolen push token | flags `v2.0.0` | flags `v2.0.0` as moved |
| S1b | As S1, and the attacker adds an RSL entry signed with their own key | flags | flags |
| S2 | Release tag moved back to the genuine, signed `v1.0.0` commit | flags | flags |
| S3 | Forge hides release 2: tag deleted, `main` and the RSL rewound | clone and `main` pass. Asking for `v2.0.0` gives "unable to find RSL entry", the same error as for a tag that never existed (`v9.9.9`) | flags `v2.0.0` as recorded but missing |
| S3a | Only the release tag deleted | "requested Git reference not found"; the RSL still lists `v2.0.0` | flags `v2.0.0` as recorded but missing |
| S3b | Tag deleted and the RSL cut back to the `v1.0.0` entry, `main` left ahead | clone fails: `main` does not match the latest RSL entry | flags `v2.0.0` as recorded but missing |
| S4 | Source archive replaced after release | no archive check | clean archive passes; changed file and added file both fail |
| S5 | Maintainer key moves the tag and signs the RSL entry; the recording job runs | passes | recording job refuses to rewrite the record; consumer flags `v2.0.0` as moved |
| S5b | As S5, and the recording key is used to force the new record | passes | `superseded`: record written twice, copy matches only the later one |
| S5c | Maintainer and recording keys publish a new malicious release `v3.0.0` | passes | passes |
| S6 | Repository replaced, attacker sets up their own gittuf root | passes | flags both tags as moved |
| S6b | As S6, and the manifest points at a new project the attacker records | not applicable | passes with the attacker's manifest; flags with the project ID the user already had |
| S7 | Unauthorised commit pushed to `main`, no release involved | flags | not checked (branches are out of scope) |
| S8 | New release tag `v3.0.0` created on a malicious commit with a push token, no recording job run | flags | `reverify` passes (nothing recorded to compare); `verify v3.0.0` fails (no record). See Limits for what changes when CI records it |

### Release-record scenarios

Every scenario in both tables except S12 gave the same outcomes on 2.0.0 and
2.0.1; the logs are from 2.0.1. S12 is new in 2.0.1.

| # | Scenario | Result |
| --- | --- | --- |
| S9 | Tag moved with a stolen push token; the tag push triggers the recording job, which is the genuine one | `gpa anchor` refuses ("already recorded with a different tree"); the record is unchanged; consumer flags `moved` |
| S9b | As S9, and the record is forced with `--allow-rerecord`, as an attacker who brings their own workflow on the tagged commit and reaches the key would do | Consumer gets `superseded`, with the first tree shown. The genuine release, checked from an earlier copy, also gets `superseded`, matching the first record |
| S10 | Maintainer keeps a major tag `v2` that follows `v2.x.y` and re-records it on purpose | Without `--allow-moved v2`: `superseded`. With it: passes, history still printed |
| S11 | Recording job re-runs on an unchanged tag | "already recorded with this tree; skipping". No second transaction |
| S12 | The same tree recorded twice with different SBOMs, as two CI platforms did for `v1.0.1` under 1.x | `verify` and `reverify` pass; the history shows two revisions with the same tree |

## Reading the results

Where an attacker holds only a push token (S1, S1b, S2, S3a, S3b), both systems
catch the change. gittuf also covers branch updates (S7) and new tags signed by
the wrong key (S8), which this framework does not check unless the tag was
recorded.

The two systems differ where the repository itself can no longer be trusted:

- **S3, freeze.** The forge serves an older, consistent state. gittuf treats
  this as out of scope, because a user with an earlier copy would notice; a
  first-time user has no earlier copy. The release record sits outside the forge,
  so a fresh clone still learns that `v2.0.0` was released.
- **S6, repository replaced.** gittuf's trust starts from the root key in the
  repository. A replaced repository brings a new root, and every check passes.
  The release record starts from the project ID on the chain, which the attacker
  cannot rewrite.
- **S4, archives.** gittuf checks Git references. Release archives are outside
  it. `gpa verify` hashes the archive and compares it with the record.
- **S5, a misused maintainer key.** gittuf accepts any update the maintainer key
  signs. The release record is written once. Rewriting it needs the recording
  key and a deliberate override, and even then every verifier sees that the
  record was written twice and what it said first.

## Limits

- **S5c.** Keys used as intended can publish a malicious new release. Neither
  system can tell that apart from a genuine one. That is a trust decision about
  the people holding the keys.
- **S6b.** A user who takes the project ID from the replaced repository's own
  manifest is checking the attacker's records. The check only helps a user who
  already holds the project ID, from an earlier clone, a package registry entry
  or the project's documentation.
- **S8.** A tag that was never recorded has nothing to compare against. `gpa
  verify` fails on it, and `reverify` does not list it. The bench runs no CI, so
  nothing records the new tag. With the template installed, pushing a `v*` tag
  starts the recording job, and the job records it. The attacker's release then
  verifies, as in S5c, unless the platform stops them creating `v*` tags (a
  GitHub tag ruleset or GitLab protected tags) or a reviewer rejects the run.
  These settings sit outside the workflow file on purpose: a tag push runs the
  workflow file from the tagged commit, so a check inside the file can be
  removed by whoever makes the tag.
- **The recording job.** S9 relies on the recording job refusing to rewrite a
  record. A workflow edited to pass `--allow-rerecord` (S9b), or a stolen key used
  directly, can still write a second record. The record then shows as
  `superseded`, so the change is visible, but it is not prevented. Keeping the
  key as an environment secret for `v*` tags only, limiting who can create `v*`
  tags, and protecting the branch holding the workflow are what stand in the way
  of that; `workflow-tamper-protection.md` covers the last.
- **One bench.** This is a single-case mechanism experiment on one repository.
  It shows what each design detects, not how often each attack happens.

## Reproduce

```bash
# start a local chain (see data/gittuf-comparison/00_setup.sh for the expected RPC)
bash data/gittuf-comparison/00_setup.sh
bash data/gittuf-comparison/scenarios.sh S1         # S0 to S6b
bash data/gittuf-comparison/scenarios_extra.sh S3a  # S3a, S3b, S7, S8
bash data/gittuf-comparison/scenarios_release.sh S9 # S5b, S5c, S9, S9b, S10, S11, S12
```

The scripts were run from a scratch directory. Local paths in them and in the
output are written as `<bench>` (the scratch directory, holding this repository
as `gpa-repo/`) and `<work>` (`<bench>/work`); replace both before running. The
bench also needs gittuf v0.18.0 and a solc-js 0.8.28 build for `deploy-local.js`.
The keys in `lib.sh` are Hardhat's published development accounts and hold
nothing.
