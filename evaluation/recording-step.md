# The recording step when a tag is already recorded

Collected 2026-12-03 with `git-provenance-anchor` 2.0.0 on the local bench
(`gittuf-comparison.md` describes it). No live network.
Script and output: `data/recording-step/`.

## Why this record exists

This project records each release from two CI platforms, GitHub Actions and
GitLab CI. For `v2.0.0`, GitHub wrote the record first. GitLab then found the
same tree already recorded and correctly skipped the write. Its next step,
`gpa verify --sbom`, compared the SBOM it had just generated with the SBOM hash
GitHub had recorded. They differed, and the job failed. The tree matched on all
three networks.

The SBOMs differed because Syft writes a timestamp and a random serial number
into every CycloneDX document. A second run never produces the same bytes, on
the same platform or another. Once a tag is recorded, a later job's own SBOM can
never match the stored hash.

## The step now

After `gpa anchor`, the job reads which networks it wrote to. It checks the tree
on every configured network, and the SBOM only on the networks it wrote to. The
recorded SBOM is the one from whichever job wrote first. Only that job publishes
its SBOM as a release file, so the published file always matches the chain.

## Result

| Case | Exit | What happened |
| --- | --- | --- |
| First job, tag not yet recorded | 0 | Record written; tree and SBOM checks pass (`out1.txt`) |
| Second job, same tree, its own new SBOM | 0 | "already recorded with this tree; skipping"; tree check passes; no SBOM check (`out2.txt`) |
| The previous step on that second job, for comparison | 1 | SBOM mismatch, as on GitLab for `v2.0.0` (`out3.txt`) |
| Tag moved to a different tree | 1 | Refused: "already recorded with a different tree" (`out4.txt`) |

The same shell text, taken from the GitHub and GitLab templates, was also run on
the bench: a GitHub re-run and a GitLab job after GitHub both exit 0 without
writing, and a GitLab job that writes first checks its SBOM and uploads it.

## What this does not change

A moved tag is still refused, and a forced second record still shows as
`superseded`. Nothing about the record, the contract or `gpa verify` changed;
this is a change to the CI templates only. The `v2.0.0` templates in the npm
package still have the previous step; the repository copies have the new one.
