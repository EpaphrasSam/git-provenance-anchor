# The 2.0.1 release on the production networks

Run 2026-12-03. npm `git-provenance-anchor@2.0.1`, tag `v2.0.1`, commit `23eff42`,
tree `ecd2d38017689efe3cedf01159a9b8032d06d521`, on GitHub and GitLab.

## Recording

| Platform | Run | Result |
| --- | --- | --- |
| GitHub Actions | [run 47194407621](https://github.com/EpaphrasSam/git-provenance-anchor/actions/runs/47194407621) | Wrote revision 1 on Arbitrum One, OP Mainnet and zkSync Era; tree and SBOM checks passed; attached `sbom-v2.0.1.cdx.json` to the [release](https://github.com/EpaphrasSam/git-provenance-anchor/releases/tag/v2.0.1) |
| GitLab CI | [pipeline 3150501684](https://gitlab.com/EpaphrasSam/git-provenance-anchor/-/pipelines/3150501684) | Found the tree already recorded and skipped the write; tree check passed |

The record was written once, by the GitHub job.

## Checks with the published 2.0.1

| Check | Result |
| --- | --- |
| `gpa verify --ref v2.0.1 --tag v2.0.1` on all three networks | `pass`; tree matches; revision 1 on each |
| `gpa verify --ref v2.0.0 --tag v2.0.0 --sbom sbom-v2.0.0.cdx.json` on all three networks | `pass`; `sbomMatch=true`, SBOM SHA-256 `17bb292c048fe5363685c2a76d964799f90e2f319d33e08c36990a163e6d07fa` |

The `v2.0.0` SBOM was kept from that release's CI run and is attached to the
[`v2.0.0` release](https://github.com/EpaphrasSam/git-provenance-anchor/releases/tag/v2.0.0).
