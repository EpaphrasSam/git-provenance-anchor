# The 2.1.0 release on the production networks

Run 2026-12-04. npm `git-provenance-anchor@2.1.0`, tag `v2.1.0`, commit
`f7f036176da3a9d687c3a94d857d76cc08cb2736`, tree
`661a28bb0bf70f29fd8acc97ed52be5879471cbd`, on GitHub and GitLab. Project
`0xd5a2d84a505835208164492fb3b9cf1331b361eed0e7ad977639f2a7aae6264e`.

## Recording

| Platform | Run | Result |
| --- | --- | --- |
| GitHub Actions | [run 47369310524](https://github.com/EpaphrasSam/git-provenance-anchor/actions/runs/47369310524) | Wrote revision 1 on Arbitrum One, OP Mainnet and zkSync Era; tree and SBOM checks passed; attached `sbom-v2.1.0.cdx.json` to the [release](https://github.com/EpaphrasSam/git-provenance-anchor/releases/tag/v2.1.0). 42 s in all: 28 s for the recording job, 7 s for the job that attached the SBOM |
| GitLab CI | [pipeline 3154423363](https://gitlab.com/EpaphrasSam/git-provenance-anchor/-/pipelines/3154423363), job 18656322219 | Found the tree already recorded on each network and skipped the write; tree check passed; 47 s |

The record was written once, by the GitHub job. The SBOM's SHA-256 is
`2013582b8d40b24b80efef5ab1e4cf153282651ede7cc4f7f1be79135c6b28cf`.

| Network | Transaction | Block | Gas used | Fee (ETH) |
| --- | --- | --- | --- | --- |
| Arbitrum One | `0xc48cff5eb9cb04379ccdf13d587823393ea0d94200511c44e19a8624d92726f6` | 530150430 | 103626 | 2.079152064e-6 |
| OP Mainnet | `0x40bc21c52cfebdeb481b4b0056995bca54c3ad60770a43d8be7ab14af2df359b` | 160400348 | 99524 | 1.15831319991e-7 (L1 data fee included) |
| zkSync Era | `0xb8e7759ff989c38ab79614cc7dd13ee43d8b0377d1c79ad84461cefe0b636a73` | 73225458 | 129385 (EraVM) | 5.85467125e-6 |

## Repository URL binding

Both repository URLs are bound to the project on all three networks, from the
project owner's address `0x52eaE29937b149B7a0f3D7516C81aD561B96c043`.

| URL (binding id) | Network | Transaction | Block | Gas used | Fee (ETH) |
| --- | --- | --- | --- | --- | --- |
| `github.com/epaphrassam/git-provenance-anchor` (`0x95fbc5ceaf0050b0385157ec130115086588884eb190fdc1ae68e9544162d22a`) | Arbitrum One | `0xbcb8c522cfb902f577e5bfcb9f5fa0116a780c5da957d56c6ddb4910554cc2f9` | 530151896 | 166336 | 3.33004672e-6 |
| | OP Mainnet | `0x5655edfe88d50c640188285b8ae3b508e242123c3355df7f2cce33c0a9c787de` | 160400562 | 162588 | 1.79306022494e-7 |
| | zkSync Era | `0x4ab3e2ee842601e9adef184766e69163e99fe1413c44aa10cb3c99a795f60a83` | 73225675 | 130199 (EraVM) | 5.89150475e-6 |
| `gitlab.com/epaphrassam/git-provenance-anchor` (`0x29d277b6f62fe187b7bd4c79d36d1122b1edb3a24effa98817c55c97aab1951e`) | Arbitrum One | `0x30e4d59e6eb364935a6a5f656d9593f7013a22c762a34e0f256a556ea018a835` | 530153696 | 166434 | 3.33367302e-6 |
| | OP Mainnet | `0xe2856a84498e1d4ef120124ac8f587e703239fe9389d77d47b27a13c393e1ebf` | 160400771 | 162600 | 1.77378662338e-7 |
| | zkSync Era | `0x41181ba154284cb7e14efeda87779b56d0bbd8c89d64a772b3467f280786a4a2` | 73225847 | 145517 (EraVM) | 6.58464425e-6 |

Fees are gas used times the effective gas price; the OP Mainnet fees include the
receipt's L1 data fee.

## Checks with the published 2.1.0

| Check | Result |
| --- | --- |
| `gpa verify --tag v2.1.0 --ref v2.1.0 --sbom sbom-v2.1.0.cdx.json --require-all-networks` on all three networks | `pass`; tree and SBOM match; revision 1 on each |
| `gpa binding` for both URLs | Both point to the project above, owner `0x52eaE29937b149B7a0f3D7516C81aD561B96c043`, on all three networks |
