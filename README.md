# git-provenance-anchor

Trust-minimized software provenance for Git, using selective Layer-2 blockchain anchoring.

Lets anyone verify, without trusting any operator, that the code a project distributes is the code its
maintainers actually released. Research artifact accompanying an MPhil thesis at Kwame Nkrumah
University of Science and Technology.

## What it does

**At release time.** A tag push triggers a dedicated, minimal CI workflow that never invokes the
project's own build scripts. It checks out the tagged state, takes the tree hash Git already maintains
(`git rev-parse <tag>^{tree}`), generates a CycloneDX SBOM with Syft and hashes it, then submits both
hashes to the `AnchorRegistry` contract on each target network. The contract checks the sender is on
that project's allowlist and records the submission permanently.

Only hashes go on-chain, so the cost of anchoring does not depend on repository size. The SBOM file
itself is kept beside the release: on GitHub as a file on the release (`sbom-<tag>.cdx.json`), on
GitLab in the project's package registry (package `sbom`, version `<tag>` without its leading `v`).
CI artifacts are not used for this because they expire.
Only the job that wrote the record publishes its SBOM. A second CI platform, or a re-run, that finds
the tree already recorded skips the write and checks the tree only: Syft never produces the same
SBOM bytes twice, so its own SBOM could not match the stored hash.

**At verification time.** A consumer recomputes the tree hash from a downloaded artifact, reads the
anchor from the chain — free and without permission — and compares. Files present in the artifact but
absent from the anchored tree must be declared in the repository-tracked manifest, each with the
SHA-256 digest of its contents; undeclared files, and declared files whose contents differ, fail.
The manifest is read from the artifact itself and is part of the recorded tree, so a matching record
is what authenticates its declarations. A separate mode re-checks already-anchored tags against the
repository's current state, catching retroactive tag moves.

**A release record is written once.** `gpa anchor` refuses to record a tag again with a different
tree, so a moved tag cannot quietly replace its own record through CI. If a record has nevertheless
been written again with a different tree (for example with a stolen key or `--allow-rerecord`),
`verify` and `reverify` report it as `superseded` and show the first record beside the latest. A
record written more than once with the same tree, as two CI platforms did under 1.x, is not a moved
release: it passes, the history is printed, and an SBOM matching any of those revisions is accepted. Tags that are meant
to move, such as a `v1` that follows the latest `v1.x.y`, are accepted only when the verifier names
them with `--allow-moved`.

**Where code is fetched.** The same comparison runs inside Git. With the framework's hooks
installed (`gpa hooks install --global`, or `gpa clone <url>` for one repository), Git itself
refuses a release tag that no longer matches its record when it clones or fetches, and a server
running the `pre-receive` hook rejects a push that moves one. `gpa download` does the same for
release archives: it keeps an archive only if it matches. A maintainer can bind the repository
URL to the project on chain (`gpa bind`), so a user's tool finds the project from the URL alone,
even if the repository has been replaced. See [Enforcing the record where code is fetched](#enforcing-the-record-where-code-is-fetched).

Without those, the record is a detective control: it turns silent tampering into a mismatch that
anyone can find. In both cases an attacker who has stolen a project's anchoring key can record a
new release that verifies; rewriting a release that is already recorded shows as `superseded`.
That risk is bounded by per-repository keys and on-chain revocation (`gpa allowlist remove`)
rather than prevented.

### Verification results

| Status | Meaning |
|--------|---------|
| `pass` | The artifact's tree hash equals the release record on every configured network that holds one. A network without a record is reported in the message, and fails only with `--require-all-networks` |
| `pass_with_extras` | It matches after removing declared generated files, and each declared file matches its recorded digest |
| `pass_with_unchecked_extras` | It matches after removing paths declared by a schema 1 manifest, which records no digests, so those paths were not content-checked |
| `superseded` | The release record was written again with a different tree, and the tag was not allowed to move; the report says whether the artifact matches the first record |
| `fail` | Anything else: content mismatch, no record on any network, networks disagree, SBOM mismatch, or a declared file that differs from its digest |

`verify` exits non-zero for `superseded` and `fail`. `reverify` reports `ok`, `moved`,
`missing_ref`, `missing_anchor`, `superseded` or `network_error` per record. A branch snapshot is
`ok` while every recorded state of the branch is still in its history, so ordinary commits after a
snapshot do not count against it; it is `rewritten` when a recorded state has left the history.
This needs the full history: a shallow clone reports such a snapshot as `missing_ref`.
`gpa anchors --all` lists every revision of every record from the event log.

## Enforcing the record where code is fetched

```bash
gpa hooks install --global                 # every repository of this user
gpa clone https://github.com/owner/repo    # or: one clone, and every later fetch in it
gpa download https://github.com/owner/repo/archive/refs/tags/v1.2.0.tar.gz \
  --tag v1.2.0 --repo-url https://github.com/owner/repo
```

Git's `reference-transaction` hook sees every ref Git is about to write. For each incoming
release tag the hook reads the tag's record on each network and Git refuses the whole update if
any network holds a different tree, or a record that was rewritten (`superseded`). A tag with
no record gives a warning (or a refusal with `gpa.requireRecord=true`). If no network can be
read, the update is refused, since a check that cannot run must not pass; `gpa.failClosed=false`
turns that into a warning. Networks that answer decide when others do not. With
`gpa.checkMissing=true`, `post-checkout` also lists, after a clone, recorded releases the clone
did not receive; it is off by default because it reads every network's whole event log, which
took minutes on public endpoints, and a scheduled `gpa reverify` finds the same thing. The same
check runs on a server as `pre-receive`.

| Git setting | Effect |
|---|---|
| `gpa.<url>.project` | Pin the project for a remote URL |
| `gpa.network` | Networks to read (repeatable; default Arbitrum One, OP Mainnet, zkSync Era) |
| `gpa.requireRecord` | Refuse release tags that have no record |
| `gpa.requireAllNetworks` | Refuse a tag that some configured network has not recorded |
| `gpa.allowMoved` | Tags meant to move, such as `v1` (repeatable) |
| `gpa.failClosed` | `false` lets a release tag through, with a warning, when no network can be read (default: refuse) |
| `gpa.timeout` | Seconds before giving up on the networks (default 60) |
| `gpa.networkTimeout` | Seconds one network may take before it counts as unreadable, so the others decide (default 20) |
| `gpa.checkMissing` | `true` lists recorded releases a clone did not receive (off by default; slow) |
| `gpa.skip` | Turn the check off |

The project is found from, in order: a pin, the on-chain binding for the remote URL, the ID the
clone saved at its first clone, then the incoming tags' manifests (trust on first use). A
maintainer creates the binding once per network, from the key that owns the project:

```bash
gpa bind --repo-url https://github.com/owner/repo
gpa binding https://github.com/owner/repo      # anyone can read it
```

A binding is first come, first served. Someone can bind the URL of a repository that has not
opted in, which makes the check refuse that repository for users who have no pin; a pin
overrides it.

The hooks run wherever Git's own command-line program fetches: `git`, npm and pip Git
dependencies, Go with `GOPROXY=direct`, and Cargo with `net.git-fetch-with-cli = true`. They do
not run for Go's default module proxy or Cargo's built-in Git library, which do not use Git, or
for archives downloaded without `gpa download`. Measurements are in
`evaluation/git-native-enforcement.md`.

## Supported networks

| Network | Status |
|---------|--------|
| Arbitrum One | Live at `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` |
| OP Mainnet | Live at `0x18600ECbC47aC362240b2CD87d92345eD426DC08` |
| zkSync Era | Live at `0x49eD55AD9Ae06f4652cA0082D861Cd4B0aB1fDAB` |
| Arbitrum Sepolia | Live at `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` |
| OP Sepolia | Live at `0x253F20c2b74dc44B4ea908bE6674EEC8deA72622` |
| zkSync Era Sepolia | Live at `0x49eD55AD9Ae06f4652cA0082D861Cd4B0aB1fDAB` |
| Any EVM chain | Deployable with `scripts/deploy.ts` and a network entry in `hardhat.config.ts` |

Anchoring to several chains at once is the intended configuration, so that no
single chain's availability determines whether a release can be verified.

## Verified properties

Each claim below has a record under `evaluation/` with the evidence and a command
to reproduce it. Full index in [`evaluation/README.md`](evaluation/README.md).

- A live deployment refuses anchors from accounts outside the project allowlist —
  `evaluation/access-control.md`
- The anchored tree hash is identical on Windows, Linux, a CI runner, and an
  independent reimplementation — `evaluation/cross-platform-determinism.md`
- A tag push anchors on-chain from GitHub Actions and GitLab CI —
  `evaluation/ci-end-to-end.md` (recorded with 1.0.1; 2.0.1 keeps the key in a `v*`-only
  environment, with optional reviewers, described under Adopting)
- Gas per operation, measured on live deployments — `evaluation/gas-and-cost.md`
- The code at each recorded address is the compiled output of a named commit —
  `evaluation/deployed-bytecode.md`
- zkSync Era Sepolia runs the same contract under EraVM with its own gas column —
  `evaluation/zksync-sepolia.md`
- Force-moving an already-anchored tag is flagged by `gpa reverify` —
  `evaluation/tag-retargeting.md`
- Mainnet registries on Arbitrum One, OP Mainnet, and zkSync Era, with fees paid
  for deploy and a smoke anchor — `evaluation/mainnet.md`

If you deploy your own registry, run `npm run check:access-control` against it.
A failure means the deployment is not what you think it is.

## Adopting this in your own repository

1. Deploy `AnchorRegistry`, or reuse an existing deployment record in `deployments/`.
2. Run `gpa init` to create `.provenance-manifest.json`, then `gpa register`. If release archives
   contain generated files that are not in Git, generate them and declare each one with
   `gpa extras add <file> --reason "..." --source "..."`, then commit the manifest before tagging.
3. Generate a **dedicated** key for CI, fund it on each target network, and authorise it with
   `gpa allowlist add <address>`. Never reuse a personal wallet.
4. Give the key only to release-tag runs, and decide who can create release tags. On GitHub,
   create an environment named `provenance-release` limited to `v*` tags, store the key there as the
   `ANCHOR_DEPLOYER_KEY` environment secret (not a repository secret), and add a tag ruleset on
   `refs/tags/v*` that only repository admins can bypass. Required reviewers on the environment
   are optional: each release then waits for one approval. On GitLab, protect `v*` tags (Maintainers
   only) and store the key as a masked, protected variable. Optionally set a `GPA_NETWORKS`
   variable to restrict which networks are anchored.
5. Copy `workflows/provenance-anchor.yml` to `.github/workflows/`, add a CODEOWNERS entry for it,
   and protect the branch — **including `enforce_admins`**, see below.
6. Optionally copy `workflows/provenance-reverify.yml` (daily, read-only; on by default in the
   RQ2 recommendation) and, if release cadence is slow, `workflows/provenance-snapshot.yml`
   (weekly `KIND_SNAPSHOT` of the default branch). GitLab twins live beside them.

Pushing a `v*` tag then starts the recording job, which writes the record. These settings matter
because a tag push runs the workflow file from the tagged commit: anyone who can create a `v*` tag
can bring their own workflow and reach the key, so the protection has to sit in the platform's
settings, not in the file. Moving a release that is already recorded is different. The recording
command refuses to rewrite the record, and a forced rewrite shows as `superseded`, whatever the
settings.

### Protect the workflow properly

The anchoring job is the only thing that writes to the chain, so disabling it is the cheapest
attack available to anyone with write access. Requiring pull requests and code-owner review is
**not sufficient on its own**: GitHub exempts repository admins from branch protection by default,
so an admin — the account a compromised maintainer holds — can push directly to the protected
branch and GitHub will merely log that it happened.

```bash
gh api -X PUT repos/<owner>/<repo>/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": null,
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "require_code_owner_reviews": true,
    "required_approving_review_count": 1,
    "dismiss_stale_reviews": true
  },
  "restrictions": null
}
JSON
```

`enforce_admins` is the field that matters. Note that a solo maintainer cannot merge under one
required approval, since an author cannot approve their own pull request; use zero required
approvals in that case, which still blocks direct pushes.

The observed behaviour of both configurations is recorded in
`evaluation/workflow-tamper-protection.md`. Even without any protection, editing the workflow
changes the repository's tree hash, so the edit is detectable — but detection after a release is
worse than refusal before one.

## Install

```bash
npm install -g git-provenance-anchor
gpa --help
```

Without a global install:

```bash
npx --yes --package git-provenance-anchor@2.1.1 -- gpa --help
```

This is a research prototype, not a production product. Clone this repository to reproduce the
evaluation; `npm run gpa` still runs the local TypeScript tree.

## Requirements

Node.js 20 or later. No wallet or funded account is needed to compile, test, or deploy locally.

## Quick start

```bash
npm install
npm run build          # compile contracts
npm test               # contract + CLI tests (includes Windows and WSL Git oracles)
npm run test:gas       # run tests with a gas report
npm run deploy:local   # deploy to an ephemeral in-process chain
npm run gpa -- --help  # verifier / maintainer CLI
```

### CLI quick path

```bash
npm run gpa -- init
npm run gpa -- register
npm run gpa -- anchor --tag v1.0.1
# Prefer --ref on Windows so core.autocrlf cannot rewrite archive bytes:
npm run gpa -- verify --ref v1.0.1 --tag v1.0.1
npm run gpa -- reverify
```

`verify` against a directory hashes the files on disk. Release tarballs and `verify --ref`
read object-store bytes, which is what CI anchors. On Windows, a plain `git archive` with
`core.autocrlf=true` can inject CRLF and fail verification even when the tag is honest —
`--ref` forces `core.autocrlf=false` for the temporary export.

Deploying to a testnet needs a funded key. Copy `.env.example` to `.env`, set
`ANCHOR_DEPLOYER_KEY`, then:

```bash
npm run deploy:arbitrum-sepolia
npm run deploy:op-sepolia
npm run deploy:zksync-sepolia   # requires npm run build:zk and funded zkSync ETH
npm run deploy:arbitrum-one
npm run deploy:op-mainnet
npm run deploy:zksync-era      # requires zk compile --network zkSyncEra
```

Use a dedicated key, never a personal wallet. Deployment records are written to
`deployments/<network>.json` with the address, block number, gas used, compiler settings, and the
commit `contracts/` was at — without which nothing ties the deployed bytecode to a state of the
repository. Check that link at any time with `npm run verify:bytecode`.

## Repository layout

```
contracts/          AnchorRegistry.sol
test/               contract and CLI test suites
scripts/            deployment, operational and measurement scripts
deployments/        per-network deployment records
cli/                verifier CLI (`gpa`)
hooks/              Git hooks that run the check on clone, fetch and push
workflows/          CI templates for adopting projects
.github/workflows/  this repository's own anchoring workflow
manifest-schema/    JSON Schema for .provenance-manifest.json
evaluation/         measured properties, evidence, and raw collected data
```

`workflows/` holds templates that **adopting projects copy into their own repositories**. It is not CI
configuration for this repository.

`artifacts/`, `cache/`, `typechain-types/` and `node_modules/` are generated and git-ignored. They can
be deleted at any time and rebuilt with `npm install && npm run build`.

## Contract design

The contract's responsibilities are deliberately narrow: record what an authorised account submits,
reject everything else, and serve reads to anyone. It has no ability to fetch a repository or to check
that a submitted hash is correct for a given tag. All substantive verification happens in the CLI.

**No upgrade proxy, no administrative role.** Contract code is fixed at deployment. A proxy would let
an admin key change behaviour after users had begun relying on it, which is the operator-control
pattern this system exists to avoid. A fix means a new deployment at a new address; existing records
remain readable forever. There is no account that can alter another project's records, pause the
registry, or accept ether. A test asserts the complete set of state-changing functions, so adding one
requires a deliberate decision.

**Self-chosen project identifiers.** Projects are identified by a `bytes32` they claim once, not by an
`owner/name` string or a platform ID. Both alternatives would make a hosting provider the naming
authority, and the self-chosen identifier survives renames, transfers, and platform migration. A
human-readable label is stored alongside for display only, never for authorisation. Registration is
first come, first served; the residual risk is that someone claims an identifier resembling a project
they do not own, which correct verification through the manifest defeats and which costs the claimant
a transaction fee to attempt.

**Anchors are keyed on `keccak256(projectId, kind, ref)`.** The reference is passed as a string and
emitted in readable form in the event, rather than accepted pre-hashed. This is required, not
cosmetic: the CLI's re-verification mode must check *every* anchored reference, and if only a hash
reached the chain a verifier could confirm references it already knew but never discover which exist.
Including `kind` in the key prevents a tag and a branch snapshot sharing a name from overwriting one
another.

**Storage holds the latest record per key; events hold every submission.** Re-anchoring a reference
supersedes the stored record and increments its revision counter, while the superseded submission
remains permanently readable in the event log. Storage is the expensive resource and only the current
record needs cheap direct lookup; history is read exclusively by external tooling, which events serve
at a fraction of the cost.

**Hashes are `bytes32`, left-padded.** A Git tree hash is SHA-1, twenty bytes; `bytes32` accommodates
it with padding and also fits repositories using SHA-256 objects without a contract change. The
padding direction must match in the contract and in off-chain tooling — a mismatch produces
verification failures on entirely honest releases that are indistinguishable from tampering. Zero is
rejected for `treeHash` on submission, which reserves it as an unambiguous "no such anchor" value.
`sbomHash` may be zero, since a repository with no packages the generator recognises is legitimate.

**`Anchor` struct field order is load-bearing.** The timestamp, submitter and revision fields pack into
a single 32-byte slot (8 + 20 + 4), giving three slots in total. Reordering them, or widening the
timestamp to `uint256`, adds a slot to every anchor permanently.

**`ref` must stay unindexed in the event.** Indexing a string retains only its hash and discards the
value, which would break reference enumeration. A test asserts readable references come back out of
the log.

## Measured gas

Solidity 0.8.28, optimizer enabled, 200 runs. Figures from the local test suite
(`npm run test:gas`), using short fixture reference names.

| Operation | Gas |
|-----------|-----|
| Deployment | 879,549 |
| First anchor (`v1.0.1`, OP Mainnet revision 1) | 99,512 |
| Re-anchor (supersede) | 45,424 |
| `registerProject` | 94,558 |
| `allowlistAdd` | 48,679 |
| `allowlistRemove` | 26,819 |
| `transferOwnership` | 53,775 |

These are units of work, fixed by the contract and independent of network conditions. Currency cost
is gas multiplied by a live gas price, which no local or test network can meaningfully supply.

A first anchor decomposes as 21,000 for the base transaction, 66,300 for three previously empty
storage slots, and the remainder in calldata and the event. Supersession is cheaper than half a first
anchor because those slots already hold values. Anchoring without an SBOM digest leaves one of those
slots at zero and costs about 20,000 less, since writing zero over zero is free.

The reference name is part of the calldata, so real tag names cost slightly more than the short
fixtures used above. Figures measured against the live deployments, with real tag names, are in
`evaluation/gas-and-cost.md`; run `npm run evidence` to reproduce them against any deployment.

## Testing

```bash
npm test
```

Tests run against an in-process chain, using snapshot-and-restore so each test gets clean state without
redeploying. Signers are named by role — `owner`, `maintainer`, `attacker`, `reader` — because
switching signer is the only way to change what the contract sees as `msg.sender`, and a test asserting
an authorisation boundary should say plainly who is being refused.

Beyond behavioural coverage, the suite asserts properties of *absence*: the exact set of state-changing
functions, and that no route exists to accept ether. Those are the tests defending the claim that no
privileged capability exists, and they are worth more as tests than as prose.

## Toolchain

Versions are pinned exactly, and `package-lock.json` freezes transitive dependencies. Reproducing the
build requires `npm ci` rather than `npm install`.

Hardhat is pinned to 2.x because the zkSync Era plugins do not yet support Hardhat 3. Solidity is
0.8.28. The zkSync stack is pinned together — `@matterlabs/hardhat-zksync-solc` 1.5.1 with
`zksolc` 1.5.15 — because the plugin validates `zksolc` against a remote allow-list; bumping one
without the other can break compile with no source change.

EVM and EraVM compile into separate artifact trees. Always build EVM for tests, and use
`--no-typechain` for zkSync so TypeChain factories stay EVM-compatible:

```bash
npm run build       # EVM → artifacts/ + typechain-types/
npm run build:zk    # EraVM → artifacts-zk/
npm run deploy:zksync-sepolia
```

Fund zkSync Sepolia with `npx ts-node --transpile-only scripts/bridge-zksync.ts` before deploying.
Details, including a Windows path-space caveat in the linker, are in
`evaluation/zksync-sepolia.md`.

The optimizer runs setting affects gas figures, so it is reported alongside them and recorded in every
deployment file.

## Licence

Apache-2.0.
