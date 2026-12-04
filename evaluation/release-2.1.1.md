# The 2.1.1 release on the production networks

npm `git-provenance-anchor@2.1.1`, tag `v2.1.1`, commit
`663e2a2122d30df27ac2800bf06056bcab46519e`, tree
`0846882c88e4092c857752f9a994e5a2fa4fc887`, on GitHub and GitLab. Project
`0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e`.

## Recording

| Platform | Run | Result |
| --- | --- | --- |
| GitHub Actions | [run 47390540105](https://github.com/EpaphrasSam/git-provenance-anchor/actions/runs/47390540105) | Wrote revision 1 on Arbitrum One, OP Mainnet and zkSync Era; tree and SBOM checks passed; attached `sbom-v2.1.1.cdx.json` to the [release](https://github.com/EpaphrasSam/git-provenance-anchor/releases/tag/v2.1.1). 45 s in all: 30 s for the recording job, 6 s for the job that attached the SBOM |
| GitLab CI | [pipeline 3154857518](https://gitlab.com/EpaphrasSam/git-provenance-anchor/-/pipelines/3154857518), job 18659906825 | Found the tree already recorded on each network and skipped the write; tree check passed; 46 s |

The record was written once, by the GitHub job. The SBOM's SHA-256 is
`2f796dec5ca18d01eb2f76abb4823ceb4c68b98bc4e128874284abe645865cbd`.

| Network | Transaction | Block | Gas used | Fee (ETH) |
| --- | --- | --- | --- | --- |
| Arbitrum One | `0x4bceb3e070fd5aed3750c2070993a0ac09b0cddb5204cc334158ab70c25a54c8` | 530176987 | 102546 | 2.05399638e-6 |
| OP Mainnet | `0x1635a96959ec31f1fbc38d0c59b788d7730a968192bf8cbe767846a5084bc0c1` | 160403807 | 99524 | 1.11151129475e-7 (L1 data fee included) |
| zkSync Era | `0xf049148963a5329f421ea234c5af1e6e9e856980325bba93557669ce797f13d7` | 73227552 | 127984 (EraVM) | 5.791276e-6 |

Fees are gas used times the effective gas price; the OP Mainnet fee includes the
receipt's L1 data fee.

The GitHub and GitLab repository URLs are bound to the project on all three
networks; the binding transactions are in `release-2.1.0.md`.

## Checks with the published 2.1.1

| Check | Result |
| --- | --- |
| `gpa verify --tag v2.1.1 --ref v2.1.1 --sbom sbom-v2.1.1.cdx.json --require-all-networks` on all three networks | `pass`; tree and SBOM match; revision 1 on each |
| `gpa reverify` on the three networks, tag moved locally and restored | see `tag-retargeting.md` |
