import { expect } from "chai";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { ethers } from "ethers";
import { hashDirectory, treeHashToBytes32 } from "../../cli/src/lib/git-tree";
import { assertGitOk, runGit } from "../../cli/src/lib/git-exec";
import { loadManifest, MANIFEST_FILE, writeManifest } from "../../cli/src/lib/manifest";
import { reverifyProject, verifyArtifact } from "../../cli/src/lib/verify";

const repoRoot = path.resolve(__dirname, "../..");
const projectId = ethers.id("release-integrity");
const tag = "v2.0.0";

function record(treeHash: string, revision: number) {
  return {
    treeHash: treeHashToBytes32(treeHash),
    sbomHash: ethers.ZeroHash,
    timestamp: 1n,
    submitter: ethers.ZeroAddress,
    revision,
    present: true,
    address: ethers.ZeroAddress,
    chainId: 1,
  };
}

async function dir(files: Record<string, string>): Promise<string> {
  const d = await fs.promises.mkdtemp(path.join(os.tmpdir(), "gpa-integrity-"));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true });
    fs.writeFileSync(path.join(d, rel), content);
  }
  return d;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

describe("superseded release records", function () {
  this.timeout(60_000);

  it("reports a re-recorded tag as superseded and shows the artifact matches the first record", async () => {
    const original = await dir({ "app.txt": "release 2\n" });
    const moved = await dir({ "app.txt": "malicious\n" });
    const originalTree = (await hashDirectory(original)).treeHashHex;
    const movedTree = (await hashDirectory(moved)).treeHashHex;

    const report = await verifyArtifact({
      artifact: original,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      fetchAnchor: async () => record(movedTree, 2),
      listHistory: async () => [
        { revision: 1, treeHash: treeHashToBytes32(originalTree) },
        { revision: 2, treeHash: treeHashToBytes32(movedTree) },
      ],
    });
    expect(report.status).to.equal("superseded");
    expect(report.superseded).to.equal(true);
    expect(report.networks[0].history).to.deep.equal({
      revisions: 2,
      firstTreeHash: originalTree,
      latestTreeHash: movedTree,
      treeChanged: true,
      sameTreeSbomHashes: [],
    });
    expect(report.networks[0].matchesFirst).to.equal(true);
    expect(report.message).to.include("matches the first record");
  });

  it("still reports superseded when the artifact matches only the latest record", async () => {
    const original = await dir({ "app.txt": "release 2\n" });
    const moved = await dir({ "app.txt": "malicious\n" });
    const originalTree = (await hashDirectory(original)).treeHashHex;
    const movedTree = (await hashDirectory(moved)).treeHashHex;

    const report = await verifyArtifact({
      artifact: moved,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      fetchAnchor: async () => record(movedTree, 2),
      listHistory: async () => [
        { revision: 1, treeHash: treeHashToBytes32(originalTree) },
        { revision: 2, treeHash: treeHashToBytes32(movedTree) },
      ],
    });
    expect(report.status).to.equal("superseded");
    expect(report.networks[0].matchesFirst).to.equal(false);
    expect(report.message).to.include("matches only a later revision");
  });

  it("passes a record written twice with the same tree, and accepts the SBOM of either revision", async () => {
    // The 1.x dual-platform case: GitHub wrote revision 1, GitLab revision 2, same tree,
    // each with its own SBOM.
    const release = await dir({ "app.txt": "release 1.0.1\n" });
    const tree = (await hashDirectory(release)).treeHashHex;
    const sbomDir = await dir({ "github.cdx.json": "{\"by\":\"github\"}", "gitlab.cdx.json": "{\"by\":\"gitlab\"}", "other.cdx.json": "{}" });
    const sbom = (name: string) => `0x${sha(fs.readFileSync(path.join(sbomDir, name), "utf8"))}`;
    const latest = { ...record(tree, 2), sbomHash: sbom("gitlab.cdx.json") };
    const history = async () => [
      { revision: 1, treeHash: treeHashToBytes32(tree), sbomHash: sbom("github.cdx.json") },
      { revision: 2, treeHash: treeHashToBytes32(tree), sbomHash: sbom("gitlab.cdx.json") },
    ];
    const run = (sbomPath?: string) =>
      verifyArtifact({
        artifact: release,
        projectId,
        tag: "v1.0.1",
        repoRoot,
        manifest: null,
        networks: ["alpha"],
        sbomPath,
        fetchAnchor: async () => latest,
        listHistory: history,
      });

    const plain = await run();
    expect(plain.status).to.equal("pass");
    expect(plain.superseded).to.equal(false);
    expect(plain.networks[0].history?.treeChanged).to.equal(false);
    expect(plain.message).to.include("always with the same tree");

    expect((await run(path.join(sbomDir, "github.cdx.json"))).status).to.equal("pass");
    expect((await run(path.join(sbomDir, "gitlab.cdx.json"))).status).to.equal("pass");
    const wrong = await run(path.join(sbomDir, "other.cdx.json"));
    expect(wrong.status).to.equal("fail");
    expect(wrong.message).to.include("SBOM hash mismatch");
  });

  it("still reports superseded when a tag was moved and later restored", async () => {
    const original = await dir({ "app.txt": "release 2\n" });
    const originalTree = (await hashDirectory(original)).treeHashHex;
    const report = await verifyArtifact({
      artifact: original,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      fetchAnchor: async () => record(originalTree, 3),
      listHistory: async () => [
        { revision: 1, treeHash: treeHashToBytes32(originalTree) },
        { revision: 2, treeHash: treeHashToBytes32("c".repeat(40)) },
        { revision: 3, treeHash: treeHashToBytes32(originalTree) },
      ],
    });
    expect(report.status).to.equal("superseded");
    expect(report.networks[0].history?.treeChanged).to.equal(true);
  });

  it("treats a record whose first revision cannot be read as superseded", async () => {
    const original = await dir({ "app.txt": "release 2\n" });
    const originalTree = (await hashDirectory(original)).treeHashHex;
    const report = await verifyArtifact({
      artifact: original,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      fetchAnchor: async () => record(originalTree, 2),
      listHistory: async () => [{ revision: 2, treeHash: treeHashToBytes32(originalTree) }],
    });
    expect(report.status).to.equal("superseded");
  });

  it("accepts a re-recorded tag only when the verifier allows it to move", async () => {
    const latest = await dir({ "action.yml": "v1.2.0\n" });
    const latestTree = (await hashDirectory(latest)).treeHashHex;
    const report = await verifyArtifact({
      artifact: latest,
      projectId,
      tag: "v1",
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      allowMoved: ["v1"],
      fetchAnchor: async () => record(latestTree, 3),
      listHistory: async () => [
        { revision: 1, treeHash: treeHashToBytes32("a".repeat(40)) },
        { revision: 3, treeHash: treeHashToBytes32(latestTree) },
      ],
    });
    expect(report.status).to.equal("pass");
    expect(report.allowedMove).to.equal(true);
    expect(report.message).to.include("accepted as movable");
  });

  it("reverify reports superseded tags but not snapshots", async () => {
    const repo = await dir({ "app.txt": "release 2\n" });
    assertGitOk(runGit(["init"], { cwd: repo }), "init");
    assertGitOk(runGit(["config", "user.email", "gpa@test.local"], { cwd: repo }), "email");
    assertGitOk(runGit(["config", "user.name", "GPA"], { cwd: repo }), "name");
    assertGitOk(runGit(["add", "."], { cwd: repo }), "add");
    assertGitOk(runGit(["commit", "-m", "r2"], { cwd: repo }), "commit");
    assertGitOk(runGit(["tag", tag], { cwd: repo }), "tag");
    const current = runGit(["rev-parse", `${tag}^{tree}`], { cwd: repo }).stdout.trim();
    const other = "b".repeat(40);

    const result = await reverifyProject({
      repoRoot,
      gitRepo: repo,
      projectId,
      networks: ["alpha"],
      listAnchors: async (network) => [
        { network, kind: 0, ref: tag, treeHash: treeHashToBytes32(current), revision: 1 },
        { network, kind: 0, ref: tag, treeHash: treeHashToBytes32(other), revision: 2 },
        { network, kind: 1, ref: "main", treeHash: treeHashToBytes32(current), revision: 1 },
        { network, kind: 1, ref: "main", treeHash: treeHashToBytes32(current), revision: 2 },
      ],
    });
    const tagItem = result.items.find((i) => i.kind === 0)!;
    expect(tagItem.status).to.equal("superseded");
    expect(tagItem.revisions).to.equal(2);
    expect(tagItem.firstTreeHash).to.equal(current);
    expect(tagItem.detail).to.include("matches the first record");
    const snapshot = result.items.find((i) => i.kind === 1)!;
    expect(snapshot.status).to.not.equal("superseded");
    expect(result.status).to.equal("fail");
  });

  it("reverify passes a tag recorded twice with the same tree", async () => {
    const repo = await dir({ "app.txt": "release 1.0.1\n" });
    assertGitOk(runGit(["init"], { cwd: repo }), "init");
    assertGitOk(runGit(["config", "user.email", "gpa@test.local"], { cwd: repo }), "email");
    assertGitOk(runGit(["config", "user.name", "GPA"], { cwd: repo }), "name");
    assertGitOk(runGit(["add", "."], { cwd: repo }), "add");
    assertGitOk(runGit(["commit", "-m", "r1"], { cwd: repo }), "commit");
    assertGitOk(runGit(["tag", "v1.0.1"], { cwd: repo }), "tag");
    const current = runGit(["rev-parse", "v1.0.1^{tree}"], { cwd: repo }).stdout.trim();

    const result = await reverifyProject({
      repoRoot,
      gitRepo: repo,
      projectId,
      networks: ["alpha"],
      listAnchors: async (network) => [
        { network, kind: 0, ref: "v1.0.1", treeHash: treeHashToBytes32(current), revision: 1 },
        { network, kind: 0, ref: "v1.0.1", treeHash: treeHashToBytes32(current), revision: 2 },
      ],
    });
    expect(result.items[0].status).to.equal("ok");
    expect(result.status).to.equal("pass");
  });
});

describe("declared generated files bound by digest", function () {
  this.timeout(60_000);

  async function release(generated: string) {
    const manifest = {
      schemaVersion: 2 as const,
      projectId,
      extras: [{ path: "configure", reason: "generated build script", source: "autoreconf", sha256: sha("configure v2\n") }],
    };
    const tagged = await dir({ "configure.ac": "AC_INIT\n" });
    writeManifest(tagged, manifest);
    const recordedTree = (await hashDirectory(tagged)).treeHashHex;
    const artifact = await dir({ "configure.ac": "AC_INIT\n", configure: generated });
    writeManifest(artifact, manifest);
    return { recordedTree, artifact };
  }

  it("passes when every declared file matches its digest, using the manifest inside the artifact", async () => {
    const { recordedTree, artifact } = await release("configure v2\n");
    const report = await verifyArtifact({
      artifact,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      fetchAnchor: async () => record(recordedTree, 1),
    });
    expect(report.manifestSource).to.equal("artifact");
    expect(report.status).to.equal("pass_with_extras");
    expect(report.extraDigests).to.deep.equal([
      { path: "configure", expected: sha("configure v2\n"), actual: sha("configure v2\n"), ok: true },
    ]);
  });

  it("fails when content is placed at a declared path", async () => {
    const { recordedTree, artifact } = await release("configure v2\n# backdoor\n");
    const report = await verifyArtifact({
      artifact,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      fetchAnchor: async () => record(recordedTree, 1),
    });
    expect(report.status).to.equal("fail");
    expect(report.message).to.include("does not match its recorded digest");
  });

  it("does not let a verifier-side manifest override the one in the artifact", async () => {
    const { recordedTree, artifact } = await release("configure v2\n# backdoor\n");
    const report = await verifyArtifact({
      artifact,
      projectId,
      tag,
      repoRoot,
      manifest: {
        schemaVersion: 2,
        projectId,
        extras: [{ path: "configure", reason: "x", source: "x", sha256: sha("configure v2\n# backdoor\n") }],
      },
      networks: ["alpha"],
      fetchAnchor: async () => record(recordedTree, 1),
    });
    expect(report.manifestSource).to.equal("artifact");
    expect(report.status).to.equal("fail");
  });

  it("schema 2 requires a digest and a single file path; schema 1 refuses digests", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gpa-schema-"));
    expect(() =>
      writeManifest(d, { schemaVersion: 2, projectId, extras: [{ path: "configure", reason: "r", source: "s" }] })
    ).to.throw(/invalid manifest/i);
    expect(() =>
      writeManifest(d, { schemaVersion: 2, projectId, extras: [{ path: "m4/**", reason: "r", source: "s", sha256: sha("x") }] })
    ).to.throw(/invalid manifest/i);
    expect(() =>
      writeManifest(d, { schemaVersion: 2, projectId, extras: [{ path: "../outside", reason: "r", source: "s", sha256: sha("x") }] })
    ).to.throw(/invalid manifest/i);
    expect(() =>
      writeManifest(d, { schemaVersion: 1, projectId, extras: [{ path: "configure", reason: "r", source: "s", sha256: sha("x") }] })
    ).to.throw(/invalid manifest/i);
    const ok = writeManifest(d, {
      schemaVersion: 2,
      projectId,
      extras: [{ path: "build/configure", reason: "r", source: "s", sha256: sha("x") }],
    });
    expect(loadManifest(ok).extras?.[0].sha256).to.equal(sha("x"));
    expect(path.basename(ok)).to.equal(MANIFEST_FILE);
  });

  it("refuses a manifest that declares itself as a generated file", async () => {
    const artifact = await dir({ "a.txt": "a\n" });
    writeManifest(artifact, {
      schemaVersion: 2,
      projectId,
      extras: [{ path: MANIFEST_FILE, reason: "r", source: "s", sha256: sha("x") }],
    });
    let error: unknown;
    try {
      await verifyArtifact({
        artifact,
        projectId,
        tag,
        repoRoot,
        manifest: null,
        networks: ["alpha"],
        fetchAnchor: async () => record("c".repeat(40), 1),
      });
    } catch (err) {
      error = err;
    }
    expect(String(error)).to.include("cannot be declared");
  });
});
