# The recording step when a tag is already recorded

Collected 2026-12-03 with `git-provenance-anchor` 2.0.1 on the local bench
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

## What this does not cover

The two CI jobs start on the same tag push and do not wait for each other. On
this project GitHub has finished first both times (`v1.0.1`, `v2.0.0`). If the
jobs overlap, both can read "not recorded" on a network and both write. That
gives two revisions with the same tree on that network, which `gpa verify`
passes (S12 in `gittuf-comparison.md`). Each job then publishes its own SBOM,
and each file matches the networks that job wrote to. The tree check is not
affected.

## What this does not change

A moved tag is still refused, and a forced second record with a different tree
still shows as `superseded`. The record and the contract are unchanged. The
templates in the npm `2.0.0` package have the previous step; 2.0.1 ships the new
one.
