# Measured properties

Claims this project makes about itself, with the evidence behind them and a
command to reproduce each one. Where a figure came from an event that cannot be
re-run, such as a transaction already mined or a CI run already finished, the
transaction hash or run URL is recorded so it can be checked independently.

The final release is npm `git-provenance-anchor@2.1.1`, tag `v2.1.1` (commit
`663e2a2122d30df27ac2800bf06056bcab46519e`, tree
`0846882c88e4092c857752f9a994e5a2fa4fc887`). It is the release the MPhil thesis
evaluates. Each record says which release it measured. The registry contract,
the tree hash and the SBOM hash are the same in every release from 1.0.0 to
2.1.1 (no change to `contracts/` or `cli/src/lib/git-tree.ts`), so the live
deployments and the records of gas, cost, latency, throughput, access control
and hash reconstruction hold for 2.1.1 as measured.

2.x changed the verifier, the recording command, the manifest and the CI
templates. The records that depend on those were re-run with the published
2.1.1: `release-2.1.1.md`, `functional-validation.md` (rows 1a, 1b, 2, 4, 5 and
6), `tarball-sweep.md`, `tag-retargeting.md`, `repository-sample.md`,
`sha256-compat.md`, `lfs-supplement.md`, `generated-extra-adversary.md`,
`ladisa-coverage.md`, `gittuf-comparison.md` and the local bench in
`git-native-enforcement.md`. Its public-network clones were taken with the hook as
it stood before 2.1.1, which makes the same tag comparison under the same rules.
`recording-step.md` and the template counts in `workflow-impact.md` were taken on
2.0.1; "Figures reported in the thesis" below gives the counts for 2.1.1.

2.1.0 added the Git hooks, `gpa clone`, `gpa download` and the repository URL
binding (`git-native-enforcement.md`). It also reads the manifest from the ref
itself in `verify --ref`, and no longer fails a tag that some configured
network has not recorded when every network holding a record agrees
(`--require-all-networks` keeps the earlier rule). 2.1.1 is the release those
features were evaluated with.

The earlier live records name `v1.0.1` (commit
`505671a747ad353ca197401ed845fa472ac728df`, tree
`c292e36f7a3a2455432b4a3670807f4e133ed559`), the release they were taken on.

In the current verifier, `gpa verify --sbom` checks both the reconstructed tree
hash and the supplied SBOM hash against every configured network. Aggregate
verification fails on a hash mismatch, disagreement between networks, or a
missing anchor on any configured network.

If you deploy your own registry, the scripts here work against it too. They are
operator tooling, not just documentation of this deployment.

## Figures reported in the thesis

The thesis keeps only identifiers in its appendix (release, deployments, the
transactions behind the cost results) and points here for commands and data.
Two of its figures are not produced directly by a single command above, and its
identifiers are spread across several records.

**Yearly cost priced with the 2.1.1 gas.** `data/fee-history.json` and
`fee-distribution.md` were computed with the gas of the `v1.0.1` revision-1
receipts (`anchorGasUnits`: 100,095 on Arbitrum One, 99,512 on OP Mainnet,
125,161 EraVM gas on zkSync Era). The thesis prices the gas of the `v2.1.1`
record instead (102,546, 99,524 and 127,984, from `release-2.1.1.md`) at the same
365 daily blocks, with the same formula. To reproduce it, copy
`data/fee-history.json` to `data/fee-history-2.1.1-gas.json`, set its
`anchorGasUnits` to those three values, and run
`npx ts-node --transpile-only scripts/fee-analyse.ts --in fee-history-2.1.1-gas.json --out fee-2.1.1-gas-out.json --eth-usd 1900`.
The result, which the thesis reports:

| Network | Median | Highest day |
| --- | --- | --- |
| Arbitrum One | 2.0509e-6 ETH ($0.0039) | 2.1531e-5 ETH ($0.0409) |
| OP Mainnet | 1.0183e-7 ETH ($0.00019) | 1.2590e-7 ETH ($0.00024) |
| zkSync Era | 5.7913e-6 ETH ($0.0110) | 5.7913e-6 ETH ($0.0110) |

The two gas sets differ by under 3 per cent.

**Template line counts.** `workflow-impact.md` counts the 2.0.1 templates. The
2.1.1 templates differ only in the pinned package version, plus two lines
(`GIT_DEPTH: "0"`) in the GitLab re-verification template. Counting lines that
are neither blank nor comments, 2.1.1 has: GitHub release template 100, GitLab
release template 45, snapshot templates 55 (GitHub) and 21 (GitLab),
re-verification templates 25 (GitHub) and 15 (GitLab). Check with
`git show v2.1.1:workflows/<file> | grep -v '^\s*$' | grep -v '^\s*#' | wc -l`.

**Where each identifier is recorded.** The `v2.1.1` record transactions and CI
runs are in `release-2.1.1.md`; the GitHub and GitLab URL bindings, made with
2.1.0 and still in force, in `release-2.1.0.md`; the `v1.0.1` records and the
GitHub and GitLab runs that wrote its two revisions in `mainnet.md`; the paid
Ethereum comparator in `ethereum-mainnet.md`; deployment transactions in
`deployments/`.

## Records

| File | Claim | Reproduce |
| --- | --- | --- |
| `access-control.md` | A live deployment refuses anchors from accounts outside the project allowlist | `npm run check:access-control -- --send` |
| `deployed-bytecode.md` | The code at each recorded address is the compiled output of a named commit | `npm run verify:bytecode` |
| `zksync-sepolia.md` | EraVM deployment, toolchain pins, and why its gas is a separate column | `npm run deploy:zksync-sepolia` |
| `cross-platform-determinism.md` | The anchored tree hash is identical on Windows, Linux, a CI runner, and an independent reimplementation | `scripts/tree-hashes.sh` on each platform |
| `ci-end-to-end.md` | A tag push anchors on-chain with no human in the loop (1.0.x template; the 2.0.1 default is the same, with optional reviewers, see `workflow-impact.md`) | push a `v*` tag; run URL recorded |
| `tag-retargeting.md` | Force-moving an anchored tag is flagged as `moved` by `gpa reverify` | retarget locally, then `gpa reverify` |
| `gas-and-cost.md` | Gas per operation, why anchoring with an SBOM costs ~20k more, and how these differ from the test-suite figures | `npm run evidence` |
| `mainnet.md` | Live registries on Arbitrum One, OP Mainnet, and zkSync Era, with final dual-platform anchors and earlier smoke transactions identified by type | `gpa verify --tag v1.0.1 --ref v1.0.1 --network arbitrumOne --network opMainnet --network zkSyncEra` |
| `ethereum-mainnet.md` | Live Ethereum mainnet registry and one with-SBOM `v1.0.1` anchor used as a paid L1 cost comparator | `gpa verify --tag v1.0.1 --ref v1.0.1 --network ethereum --sbom-hash 4c21791f4b8c7cc9bb5200cf195309223457207a054c48986199c9a5e333a154` |
| `fee-distribution.md` | Retained aggregate costs for 365 points across a year, with arithmetic validated against Phase A receipts; `data/fee-history.json` contains inspectable daily blocks, including the corrected timestamp-interpolated zkSync series | `npm run fees:history -- --end 2026-08-12T10:44:09Z --out fee-history.json`, then `npm run fees:analyse -- --in fee-history.json --out fee-distribution-reconstructed.json --eth-usd 1900` |
| `latency.md` | Original 2026-08-12 single-window posting and settlement observation, retained as the baseline | `zks_getBlockDetails` and Blockscout batch fields, recorded in the file |
| `latency-protocol.md` | Pre-specified five-day production protocol, project isolation, caps, and implemented-metric correction | `npm run latency:preflight`; collection is complete |
| `latency-series.md` | Fifteen observations per L2: client confirmation, L1 posting, and zkSync commit/prove/execute distributions | `npm run latency:analyse` |
| `ladisa-coverage.md` | Coverage across the maintained Ladisa tree: 117 non-root node instances, 114 of which receive classifications | `python3 evaluation/ladisa-classify.py` |
| `ladisa-second-rater/` | Independent second classification, the post-briefing revision, the guide supplied beforehand, and the system briefing | the workbooks in that directory |
| `repository-sample.md` | Git-reference tree-hash reconstruction across twelve widely used projects, including fixed overhead, large-repository scaling and the archive-based reconstruction defect | `npm run sample:clone`, then compare `hashGitRef` against `git rev-parse HEAD^{tree}` |
| `tarball-sweep.md` | Published release artifacts versus the anchored tree; curl/libarchive manifests clear undeclared additions, while legitimate omission gaps remain | `npm run sample:tarballs`; diagnosis in `data/control-row-diagnosis.json` |
| `functional-validation.md` | The Chapter 3 properties, with the manifest-extra result separated from unsupported end-to-end false-positive claims | per-row records listed in the file |
| `workflow-impact.md` | Current template line counts, files added, manual steps, runtime variation and the unmeasured end-to-end noise burden | counts over the reference templates, plus `ci-end-to-end.md` |
| `sbom-coverage.md` | What Syft 1.51.0 plus CycloneDX inventories on the twelve sampled source trees, compared with recognised dependency metadata and package manifests | `npm run sample:sbom`, with a 900-second timeout and an automatic SVG-exclusion diagnostic after the fluentui timeout |
| `rq2-strategies.md` | Tag-only versus tag-plus-snapshots versus tag-plus-re-verification: the rubric re-run three ways, grounded in release cadence and priced from observed fees | `python3 evaluation/rq2-ablation.py` |
| `network-tradeoffs.md` | Cost, repeated latency and finality-security assumptions across the three production networks; a bounded client throughput burst is in `throughput.md` | figures drawn from `fee-distribution.md`, `latency-series.md`, and `throughput.md` |
| `throughput.md` | Ten sequential production snapshot anchors per L2, reported as confirmed inclusions per minute for this client, not network saturation | `npm run throughput:send` |
| `sha256-compat.md` | SHA-1 fixture passes reconstruction; a SHA-256 Git repo can store its id on the contract while `hashGitRef` / artifact verify do not match Git | `npm run sha256:compat` |
| `lfs-supplement.md` | One public LFS repo, labelled extra, not in the original twelve; `hashGitRef` matches Git and sees the pointer, not the LFS object | `npx ts-node --transpile-only scripts/lfs-supplement.ts` |
| `generated-extra-adversary.md` | A schema 2 manifest rejects different bytes at a declared generated path, and editing the manifest to match fails on the tree; schema 1 reports such files as unchecked | `npm run extras:adversary` |
| `gittuf-comparison.md` | Both systems on one bench, fifteen attack scenarios plus five release-record scenarios: what each detects for a fresh clone | `bash evaluation/data/gittuf-comparison/00_setup.sh`, then the scenario scripts |
| `git-native-enforcement.md` | Git itself refuses a moved, rolled-back or rewritten release tag on clone, fetch and push through its hooks; archives through `gpa download`; URL binding; which tools run the hook; public-network timings | `bash evaluation/data/git-native/setup.sh`, then `bash evaluation/data/git-native/scen.sh <scenario>` |
| `release-2.0.1.md` | The 2.0.1 release recorded once on all three production networks by GitHub, confirmed by GitLab, with its SBOM kept on the release; live checks of `v2.0.1` and of `v2.0.0` with its SBOM | `gpa verify --ref v2.0.1 --tag v2.0.1 --network arbitrumOne --network opMainnet --network zkSyncEra` |
| `release-2.1.0.md` | The 2.1.0 release recorded once on all three production networks by GitHub, confirmed by GitLab, with its SBOM kept on the release; the GitHub and GitLab URLs bound to the project; fees; live check of `v2.1.0` with its SBOM | `gpa verify --tag v2.1.0 --ref v2.1.0 --sbom sbom-v2.1.0.cdx.json --require-all-networks`; `gpa binding https://github.com/EpaphrasSam/git-provenance-anchor` |
| `release-2.1.1.md` | The 2.1.1 release recorded once on all three production networks by GitHub, confirmed by GitLab, with its SBOM kept on the release; fees; live check of `v2.1.1` with its SBOM | `gpa verify --tag v2.1.1 --ref v2.1.1 --sbom sbom-v2.1.1.cdx.json --require-all-networks` |
| `recording-step.md` | A second CI platform or a re-run on an already recorded tag skips the write and checks the tree only; a moved tag is still refused | `bash evaluation/data/recording-step/record-step.sh` on the bench |
| `workflow-tamper-protection.md` | Which GitHub branch protection configuration actually prevents the anchoring workflow being edited, and which only appears to | manual `gh api` calls, recorded in the file |

## Raw data

| File | Produced by |
| --- | --- |
| `data/on-chain-evidence.json` | `npm run evidence` |
| `data/access-control.json` | `npm run check:access-control -- --send` |
| `data/mainnet-phase-a.json` | receipt walk after mainnet deploy / smoke (see `mainnet.md`) |
| `data/ethereum-mainnet.json` | Ethereum L1 deploy, register, and with-SBOM anchor receipts (see `ethereum-mainnet.md`) |
| `data/fee-distribution.json` | Retained 12 August 2026 aggregate distribution and receipt validation |
| `data/fee-history.json` | 365 daily samples per network over the pinned window ending 2026-08-12T10:44:09Z; the zkSync rows were corrected on 28 September by timestamp-interpolated lookup with a maximum 600-second tolerance |
| `data/fee-distribution-reconstructed.json` | `npm run fees:analyse -- --eth-usd 1900` over the corrected `fee-history.json`; comparison series, not a replacement of the retained aggregates |
| `data/fee-arithmetic-input.json` | Archived raw-compatible fixture for checking the Arbitrum, OP and zkSync arithmetic without network access |
| `data/latency.json` | settlement timing read from each network's own batch records (see `latency.md`) |
| `data/latency-series.json` | Repeated timing probes under `latency-protocol.md` |
| `data/latency-series-summary.json` | `npm run latency:analyse` over the completed raw ledger |
| `data/throughput-burst.json` | Sequential production burst behind `throughput.md` |
| `data/sha256-compat.json` | SHA-1 vs SHA-256 object-format steps behind `sha256-compat.md` |
| `data/lfs-supplement.json` | Supplementary LFS clone measurement behind `lfs-supplement.md` |
| `data/generated-extra-adversary.json` | Two-contents extra-path run behind `generated-extra-adversary.md` |
| `data/ladisa-classification.csv` | `python3 evaluation/ladisa-classify.py`, one row per attack-tree node instance |
| `data/sample-results.json` | per-repository measurements behind `repository-sample.md` |
| `data/sample-results-2.1.1.json` | the same twelve repositories re-measured with the published 2.1.1 |
| `data/tarball-sweep-2.1.1.json` | the release tarball sweep run in WSL with the published 2.1.1, all twelve rows in one run (`tarball-sweep.md`) |
| `data/tarball-sweep-2.1.1-nomanifest-curl.json` and `data/tarball-sweep-2.1.1-nomanifest-libarchive.json` | the curl and libarchive rows of that sweep with their fixture manifests removed |
| `data/tarball-sweep-wsl.json` | the same sweep run in WSL with 2.1.0 (`tarball-sweep.md`) |
| `data/rq2-ablation.csv` and `data/rq2-ablation.json` | `python3 evaluation/rq2-ablation.py`, one row per vector per policy |
| `data/tarball-sweep.json` | `npm run sample:tarballs`; the script automatically applies the checked-in curl/libarchive fixtures to clean clones |
| `data/control-row-diagnosis.json` | Windows vs Linux (WSL) local `git archive` → `hashArtifact` vs `hashGitRef` for the mode-loss control rows |
| `data/sbom-coverage.json` | `npm run sample:sbom`, one Syft CycloneDX document summarised per sampled repository |

Both stamp the commit they were collected at, so a figure can be tied to a
specific state of the source. Neither requires a funded account, except for
`--send`, which broadcasts and therefore needs gas.

A simulated access-control run writes to `data/access-control-simulated.json`,
which is git-ignored. The two modes use separate filenames deliberately: a free
simulated run must not overwrite a broadcast record, whose transaction hashes
cannot be regenerated without spending again.

## Deployments measured

| Network | Chain ID | Registry | VM |
| --- | --- | --- | --- |
| Arbitrum Sepolia | 421614 | `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` | EVM |
| OP Sepolia | 11155420 | `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` | EVM |
| zkSync Sepolia | 300 | `0x49eD55AD9Ae06f4652cA0082D861Cd4B0aB1fDAB` | EraVM |
| Arbitrum One | 42161 | `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` | EVM |
| OP Mainnet | 10 | `0x18600ECbC47aC362240b2CD87d92345eD426DC08` | EVM |
| zkSync Era | 324 | `0x49eD55AD9Ae06f4652cA0082D861Cd4B0aB1fDAB` | EraVM |
| Ethereum | 1 | `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` | EVM |

EVM deployments compiled with solc 0.8.28; zkSync with zksolc 1.5.15 / zkvm-solc
0.8.28-1.0.2. Optimizer enabled at 200 runs. Full records under `deployments/`.

## Two kinds of claim

Most of what is recorded here is a property of this software: the allowlist check
and the determinism of the tree hash are things the code does, and anyone can
verify them from the chain and the repository.

`workflow-tamper-protection.md` is different. It documents a property of GitHub
and exists to justify a configuration recommendation rather than to evidence a
feature. The registry cannot prevent a workflow file being edited because that is
a hosting-platform capability. What it can do is make the edit visible, because the
workflow file sits inside the anchored tree. Presenting the platform setting as a
capability of this system would overstate what the design achieves.

## Not yet measured

Listed so the gaps are visible rather than discovered late.

- **Intraday fee peaks.** `fee-distribution.md` now covers a year at daily
  resolution. A denser pass over the worst days would tighten the tail, and
  Arbitrum's tail is a floor rather than a point estimate because gas units are
  held fixed there.
- **Verification latency.** Anchor settlement timing is in `latency.md`.
  `repository-sample.md` times Git-reference reconstruction only; end-to-end
  `gpa verify` timing remains open.
- **Git LFS in the field.** The original twelve still have none. A labelled extra
  clone (`lfs-supplement.md`) shows `hashGitRef` matching Git on a real pointer
  file. LFS object bytes remain outside the commitment.
- **Slow release cadences.** Nothing in the sample tags less often than every 98
  days, which is the case where periodic snapshots would matter most for RQ2.
- **Throughput capacity.** A bounded client burst is in `throughput.md` (10
  sequential anchors per production L2). It reports confirmed inclusions per
  minute for this submitting setup. It does not saturate the networks, and
  EraVM gas is still not a cross-network capacity unit.
