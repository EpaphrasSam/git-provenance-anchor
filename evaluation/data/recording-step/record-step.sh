# The recording step under test: same text as goes into the workflows.
set -euo pipefail
gpa anchor --tag "$TAG" --tree-hash "$TREE" --sbom-hash "$SBOM_HASH" | tee anchor.log
WRITTEN=$(sed -n 's/^anchoring on \([^ ]*\) .*/\1/p' anchor.log | tr '\n' ' ')
echo "written by this job: ${WRITTEN:-none}"
# The tree, on every configured network.
gpa verify --ref "$TAG" --tag "$TAG"
# The SBOM, only where this job wrote the record. Elsewhere the stored SBOM hash came
# from an earlier run, and a regenerated SBOM never has the same bytes.
for n in $WRITTEN; do
  gpa verify --ref "$TAG" --tag "$TAG" --network "$n" --sbom sbom.cdx.json
done
