# What it costs a project to adopt this

Run 2026-08-12; template counts and manual steps re-measured 2026-12-03 on the
2.0.1 templates. Measures Objective 3's commitment to assess the system's impact on
developer release workflows, using the three proxies Chapter 3 specifies.

The comparator, also from Chapter 3, is Tamanna et al.'s finding that
implementation complexity is the primary reason adoption of frameworks such as
SLSA stalls, with more than half of surveyed developers reporting difficulty
implementing hermetic builds. The claim here is a comparison against that
documented barrier, not a claim of zero friction.

## Integration effort

The line counts below are from the 2.0.1 templates.

| Measure | Value |
| --- | --- |
| New files a project must add | 2 (one workflow file, one manifest) |
| Existing project files that must change | 0 |
| GitHub Actions anchor template | 100 nonblank, non-comment lines; 138 nonblank lines (two jobs: record, publish SBOM) |
| GitLab CI anchor template | 45 nonblank, non-comment lines; 70 nonblank lines |
| Lines of manifest for a project with no build extras | 7 |
| One-time platform settings, GitHub | 1 environment (`provenance-release`, `v*` tags only) holding the key as an environment secret; 1 tag ruleset on `refs/tags/v*` that only repository admins bypass. Required reviewers optional |
| One-time platform settings, GitLab | `v*` protected tags (Maintainers only); the key as a masked, protected variable |
| Secrets required | 1 (`ANCHOR_DEPLOYER_KEY`), on the environment rather than the repository |
| Where the SBOM file is kept | GitHub: a file on the release; GitLab: the project's package registry. CI artifacts expire (GitHub at most 90 days on public repositories, GitLab.com 30 days by default) |
| Repository variables required | 1 (`GPA_NETWORKS`) |
| One-time registry transactions | 2 per network (`registerProject`, `allowlistAdd`); 6 for the evaluated three-network configuration |
| Funding or bridging | Separate operation per network where the submitting account needs funds; not included in the registry count |
| Time from tag push to verified anchor | 49 s on this repository, of which ~12 s is submission to three chains, measured on the 1.0.x template. The 2.0.1 default adds no wait; with optional reviewers, add the time until someone approves. Not constant: see below |

The optional GitHub templates contain 55 nonblank, non-comment lines for weekly
snapshots and 25 for daily re-verification, plus one snapshot variable
(`GPA_SNAPSHOT_REF`). Their GitLab twins contain 21 and 13. Snapshots run from
the default branch, so they use a second environment (`provenance-snapshot`,
default branch only) holding the same key. The registry allowlist does not
separate record kinds, so turning snapshots on makes the key reachable from the
default branch. That branch then needs the protection in
`workflow-tamper-protection.md`.
Neither mechanism is required.

## What is fixed and what varies

The workflow, secret and variable counts are properties of the reference
template. Transaction count scales with the number of networks: registration and
allowlisting each require one transaction on every registry. Funding or bridging
the account is a separate operation on each network where it is needed. The other counts do
not depend on repository size or language because the anchoring path does not
invoke the project's build. The seven-line manifest
is only the baseline for a project with no generated extras. A project that
publishes generated files needs additional, project-specific declarations.

Runtime also varies. `sbom-coverage.md` measured
Syft over the same sample and it ranges across three orders of magnitude: 2.7 s
for cobra, 59.5 s for curl, and 15 minutes for fluentui-system-icons, where
`syft dir:.` as the shipped workflow writes it did not finish at all. Excluding
`*.svg` brought that to roughly four minutes.

The core workflow configuration is fixed, but manifest work and pipeline runtime
are not. Scanning dominates runtime, and the reference workflow needs an
exclusion option on repositories with many generated assets. `sbom-coverage.md`
records that template defect.

That is worth stating plainly because it is the specific contrast with the
comparator. Tamanna et al.'s respondents struggled with hermetic builds, and a
hermetic build is hard in a way that depends entirely on what a project builds and
how: its toolchain, its dependencies, its assumptions about the machine. The
integration cost measured here has no such dependency. The anchoring workflow
does not invoke the project's build. This isolates commitment generation from
project build scripts, but it does not close every part of the XZ Utils attack.
Artifact verification still permits manifest-declared generated paths. A schema
2 manifest records each declared file's digest, so different bytes fail, but
it cannot show the declared file was produced honestly. A compiled binary is not
checked at all. See `ladisa-coverage.md` for the resulting conditional
classification.

The sampled repositories carry between 2 and 16 existing workflow files each.
Adoption adds one more alongside them and leaves the rest untouched.

## Ongoing per-release friction

| Measure | Result |
| --- | --- |
| New manual steps per release | 0. The job triggers on tag push. With optional required reviewers on GitHub, 1 approval per release |
| Must a release wait for anchor confirmation? | No. Anchoring runs alongside the release and blocks nothing |
| Re-runs of the recording job | No extra transaction when the tag is unchanged; refused when the tag has moved |
| Noise burden | Not established end to end. Precise manifests cleared all added paths in two published tarballs, but legitimate omissions remained |

The asynchrony point is load-bearing and is supported by `latency-series.md`
rather than asserted here. An anchor reaches Ethereum in minutes on the
optimistic networks and settles over days, but a maintainer waits for none of it because the
release itself never depends on the anchor. The later five-day production series
in `latency-series.md` measured median client confirmation of 4.960 seconds on
Arbitrum, 6.261 seconds on OP, and 4.856 seconds on zkSync. This is
submission-to-receipt wall time for the collector, not a manual release step.

The tarball sweep supports a narrower statement about added paths. Curl and
libarchive produce zero undeclared extras once a precise manifest is written, and
neither manifest needs a blanket wildcard. Both archives still omit legitimate
tree paths and differ from the anchors. The experiment therefore does not
establish an end-to-end noise rate.

## Against the comparator

The honest comparison is structural rather than numerical, because Tamanna et al.
report adoption difficulty rather than a line count.

What their respondents found hard was making an existing build reproducible, which
means changing how a project builds. Nothing here asks that. A project keeps its
build exactly as it is, adds a workflow that does not touch it, and declares any
files its build legitimately adds. The starting point is two files, a few one-time platform settings and two
one-off registry transactions per network, which is six registry transactions for
the evaluated three-network configuration. Funding or bridging is separate where
needed. The manifest grows when a project has generated extras.

The structural comparison is that this workflow avoids the hermetic-build
requirement. It is not a measured maintainer-adoption result, and it does not
show that adoption is free.

## Limitations

- These are properties of the artefact measured against the sample's
  characteristics, not observations of real maintainers adopting it. No project in
  the sample has adopted the system; the workflow was exercised on this repository.
- Time to first anchor comes from one CI run on testnets, recorded in
  `ci-end-to-end.md`. It excludes the human time to generate a key, add a secret,
  and register a project, which is not instrumented.
- The maintainer-perception survey Chapter 3 names as a stretch goal was not
  attempted, and Chapter 3 does not treat it as a required result.
- Line counts are of the reference templates. A project could write a shorter or
  longer equivalent.
- The reference workflow's `syft dir:.` has no exclusions and did not complete
  within 15 minutes on a 118,432-file asset repository. The template needs an
  exclusion option before it is safe to recommend for asset-heavy projects.
