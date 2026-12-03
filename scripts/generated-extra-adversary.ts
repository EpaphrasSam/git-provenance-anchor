/**
 * Generated-file adversarial boundary, for both manifest schemas.
 *
 * A tagged Git repository tracks hello.txt and its .provenance-manifest.json, which declares one
 * generated file, payload.txt. Release artifacts contain the tracked files plus payload.txt.
 * Artifact A carries the bytes the maintainer declared; artifact B carries different bytes at the
 * same path. Verification uses the manifest inside each artifact, authenticated by the recorded
 * tree. Local verify with a stubbed anchor; no live network.
 *
 *   npx ts-node --transpile-only scripts/generated-extra-adversary.ts
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { ethers } from "ethers";
import { hashDirectory, treeHashToBytes32 } from "../cli/src/lib/git-tree";
import { assertGitOk, gitTreeHash, runGit } from "../cli/src/lib/git-exec";
import { verifyArtifact } from "../cli/src/lib/verify";
import { MANIFEST_FILE, writeManifest, type ProvenanceManifest } from "../cli/src/lib/manifest";

const PROJECT_ID = ethers.id("gpa-generated-extra-adversary");
const TAG = "v-extra";
const EXTRA_PATH = "payload.txt";
const EXTRA_A = "payload-one\n";
const EXTRA_B = "payload-TWO\n";

const sha256 = (body: string) => crypto.createHash("sha256").update(body, "utf8").digest("hex");

function manifestFor(schemaVersion: 1 | 2, declaredBody: string): ProvenanceManifest {
  const extra = {
    path: EXTRA_PATH,
    reason: "generated file absent from the Git tree",
    source: "adversary fixture",
  };
  return {
    schemaVersion,
    projectId: PROJECT_ID,
    extras: [schemaVersion === 2 ? { ...extra, sha256: sha256(declaredBody) } : extra],
  };
}

function writeTree(
  root: string,
  manifest: ProvenanceManifest,
  extraBody: string | null,
  trackedHello = "hello\n"
): void {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "hello.txt"), trackedHello);
  writeManifest(root, manifest);
  if (extraBody !== null) fs.writeFileSync(path.join(root, EXTRA_PATH), extraBody);
}

function commitAndTag(dir: string): void {
  assertGitOk(runGit(["init"], { cwd: dir }), "init");
  assertGitOk(runGit(["config", "user.email", "gpa@test.local"], { cwd: dir }), "email");
  assertGitOk(runGit(["config", "user.name", "GPA"], { cwd: dir }), "name");
  assertGitOk(runGit(["config", "core.autocrlf", "false"], { cwd: dir }), "crlf");
  assertGitOk(runGit(["add", "."], { cwd: dir }), "add");
  assertGitOk(runGit(["commit", "-m", "fixture"], { cwd: dir }), "commit");
  assertGitOk(runGit(["tag", TAG], { cwd: dir }), "tag");
}

async function runSchema(schemaVersion: 1 | 2, mk: (p: string) => string) {
  const manifest = manifestFor(schemaVersion, EXTRA_A);
  const repo = mk(`gpa-gx${schemaVersion}-repo-`);
  writeTree(repo, manifest, null);
  commitAndTag(repo);
  const gitTree = gitTreeHash(repo, TAG);
  const fromDir = await hashDirectory(repo);
  if (fromDir.treeHashHex !== gitTree) {
    throw new Error(`fixture hashDirectory ${fromDir.treeHashHex} != git ${gitTree}`);
  }
  const anchor = {
    treeHash: treeHashToBytes32(gitTree),
    sbomHash: ethers.ZeroHash,
    timestamp: 0n,
    submitter: ethers.ZeroAddress,
    revision: 1,
    present: true,
    address: ethers.ZeroAddress,
    chainId: 31337,
  };
  const verify = (artifact: string) =>
    verifyArtifact({
      artifact,
      projectId: PROJECT_ID,
      tag: TAG,
      repoRoot: repo,
      manifest: null,
      networks: ["local"],
      fetchAnchor: async () => anchor,
    });

  const a = mk(`gpa-gx${schemaVersion}-a-`);
  writeTree(a, manifest, EXTRA_A);
  const b = mk(`gpa-gx${schemaVersion}-b-`);
  writeTree(b, manifest, EXTRA_B);
  // B with its manifest rewritten to declare B's bytes: the manifest is in the recorded tree,
  // so changing it changes the tree.
  const bForged = mk(`gpa-gx${schemaVersion}-bf-`);
  writeTree(bForged, manifestFor(schemaVersion, EXTRA_B), EXTRA_B);
  // An extra file the manifest does not declare, beside the declared one.
  const undeclared = mk(`gpa-gx${schemaVersion}-u-`);
  writeTree(undeclared, manifest, EXTRA_A);
  fs.writeFileSync(path.join(undeclared, "other.txt"), "not declared\n");
  const trackedSwap = mk(`gpa-gx${schemaVersion}-s-`);
  writeTree(trackedSwap, manifest, EXTRA_A, "HELLO\n");

  const row = async (artifact: string) => {
    const r = await verify(artifact);
    return { status: r.status, manifestSource: r.manifestSource, extraDigests: r.extraDigests, message: r.message };
  };
  return {
    schemaVersion,
    gitTree,
    artifactA_declaredBytes: await row(a),
    artifactB_otherBytesSamePath: await row(b),
    artifactB_manifestRewrittenToMatch: await row(bForged),
    undeclaredExtra: await row(undeclared),
    trackedContentSwap: await row(trackedSwap),
  };
}

async function main() {
  const temps: string[] = [];
  const mk = (prefix: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    temps.push(dir);
    return dir;
  };

  const schema1 = await runSchema(1, mk);
  const schema2 = await runSchema(2, mk);
  const out = {
    collectedAt: new Date().toISOString(),
    version: JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).version,
    method:
      `Tagged repository tracks hello.txt and ${MANIFEST_FILE}, which declares ${EXTRA_PATH}. ` +
      "Artifacts add the generated file; verification reads the manifest inside each artifact. " +
      "Stubbed on-chain tree hash. No live network.",
    extraPath: EXTRA_PATH,
    extraA: { body: EXTRA_A.replace("\n", "\\n"), sha256: sha256(EXTRA_A) },
    extraB: { body: EXTRA_B.replace("\n", "\\n"), sha256: sha256(EXTRA_B) },
    schema1,
    schema2,
    summary: {
      schema1AcceptsOtherBytesAtDeclaredPath: schema1.artifactB_otherBytesSamePath.status === "pass_with_unchecked_extras",
      schema2AcceptsDeclaredBytes: schema2.artifactA_declaredBytes.status === "pass_with_extras",
      schema2RejectsOtherBytesAtDeclaredPath: schema2.artifactB_otherBytesSamePath.status === "fail",
      schema2RejectsRewrittenManifest: schema2.artifactB_manifestRewrittenToMatch.status === "fail",
      bothRejectUndeclaredExtra: schema1.undeclaredExtra.status === "fail" && schema2.undeclaredExtra.status === "fail",
      bothRejectTrackedSwap: schema1.trackedContentSwap.status === "fail" && schema2.trackedContentSwap.status === "fail",
    },
  };

  const outPath = path.join(__dirname, "..", "evaluation", "data", "generated-extra-adversary.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out.summary, null, 2));
  console.log(`\nWrote ${outPath}`);

  for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
