import { expect } from "chai";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { ethers } from "ethers";
import { hashArchive, hashDirectory, treeHashToBytes32 } from "../../cli/src/lib/git-tree";
import { assertGitOk, runGit } from "../../cli/src/lib/git-exec";
import { verifyArtifact, reverifyProject } from "../../cli/src/lib/verify";

const repoRoot = path.resolve(__dirname, "../..");
const projectId = ethers.id("verify-regression");
const tag = "v1";

function anchor(treeHash: string, sbomHash: string, present = true) {
  return {
    treeHash: present ? treeHashToBytes32(treeHash) : ethers.ZeroHash,
    sbomHash,
    timestamp: 1n,
    submitter: ethers.ZeroAddress,
    revision: present ? 1 : 0,
    present,
    address: ethers.ZeroAddress,
    chainId: 1,
  };
}

async function artifactFixture(): Promise<{ directory: string; treeHash: string }> {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "gpa-verify-unit-"));
  await fs.promises.writeFile(path.join(directory, "file.txt"), "verified\n");
  return { directory, treeHash: (await hashDirectory(directory)).treeHashHex };
}

describe("verify report regressions", function () {
  this.timeout(60_000);

  it("reports matching and mismatching SBOM hashes", async () => {
    const fixture = await artifactFixture();
    const sbomPath = path.join(fixture.directory, "..", `sbom-${Date.now()}.json`);
    fs.writeFileSync(sbomPath, '{"bomFormat":"CycloneDX"}\n');
    const sbomHash = `0x${crypto.createHash("sha256").update(fs.readFileSync(sbomPath)).digest("hex")}`;

    const matching = await verifyArtifact({
      artifact: fixture.directory,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      sbomPath,
      fetchAnchor: async () => anchor(fixture.treeHash, sbomHash),
    });
    expect(matching.status).to.equal("pass");
    expect(matching.computedSbomHash).to.equal(sbomHash);
    expect(matching.networks[0].matchesSbom).to.equal(true);

    const mismatching = await verifyArtifact({
      artifact: fixture.directory,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha"],
      sbomPath,
      fetchAnchor: async () => anchor(fixture.treeHash, ethers.ZeroHash),
    });
    expect(mismatching.status).to.equal("fail");
    expect(mismatching.networks[0].matchesSbom).to.equal(false);
    expect(mismatching.message).to.include("SBOM hash mismatch");
  });

  it("passes when one network matches and another holds no record, and says so", async () => {
    const fixture = await artifactFixture();
    const options = {
      artifact: fixture.directory,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha", "beta"],
      fetchAnchor: async (_root: string, network: string) =>
        anchor(fixture.treeHash, ethers.ZeroHash, network === "alpha"),
    };
    const report = await verifyArtifact(options);

    expect(report.status).to.equal("pass");
    expect(report.networks.map((item) => [item.network, item.anchor.present])).to.deep.equal([
      ["alpha", true],
      ["beta", false],
    ]);
    expect(report.message).to.include("recorded on 1 of 2 networks (no record on beta)");

    const strict = await verifyArtifact({ ...options, requireAllNetworks: true });
    expect(strict.status).to.equal("fail");
    expect(strict.message).to.include("Missing anchor on configured network(s): beta");
  });

  it("still fails when the only network holding a record disagrees with the artifact", async () => {
    const fixture = await artifactFixture();
    const report = await verifyArtifact({
      artifact: fixture.directory,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha", "beta"],
      fetchAnchor: async (_root, network) => anchor("f".repeat(40), ethers.ZeroHash, network === "alpha"),
    });
    expect(report.status).to.equal("fail");
  });

  it("reads the manifest from the ref itself when verifying a Git ref in a bare repository", async () => {
    const work = await fs.promises.mkdtemp(path.join(os.tmpdir(), "gpa-ref-manifest-"));
    fs.writeFileSync(path.join(work, "a.txt"), "a\n");
    fs.writeFileSync(
      path.join(work, ".provenance-manifest.json"),
      JSON.stringify({ schemaVersion: 1, projectId, label: "ref-manifest", extras: [] }, null, 2) + "\n"
    );
    for (const args of [["init"], ["config", "user.email", "gpa@test.local"], ["config", "user.name", "GPA"], ["add", "."], ["commit", "-m", "r"], ["tag", tag]]) {
      assertGitOk(runGit(args, { cwd: work }), args[0]);
    }
    const treeHash = runGit(["rev-parse", `${tag}^{tree}`], { cwd: work }).stdout.trim();
    const bare = `${work}-bare.git`;
    assertGitOk(runGit(["clone", "-q", "--bare", work, bare], { cwd: os.tmpdir() }), "clone --bare");

    const report = await verifyArtifact({
      gitRef: tag,
      gitRepo: bare,
      projectId,
      tag,
      repoRoot,
      networks: ["alpha"],
      fetchAnchor: async () => anchor(treeHash, ethers.ZeroHash),
    });
    expect(report.status).to.equal("pass");
    expect(report.manifestSource).to.equal("artifact");
  });

  it("fails when configured networks anchor different tree hashes", async () => {
    const fixture = await artifactFixture();
    const report = await verifyArtifact({
      artifact: fixture.directory,
      projectId,
      tag,
      repoRoot,
      manifest: null,
      networks: ["alpha", "beta"],
      fetchAnchor: async (_root, network) =>
        anchor(network === "alpha" ? fixture.treeHash : "f".repeat(40), ethers.ZeroHash),
    });

    expect(report.status).to.equal("fail");
    expect(report.networks.map((item) => item.matchesComputed)).to.deep.equal([true, false]);
    expect(report.message).to.include("Networks disagree on the anchored tree hash");
  });

  it("reports, but passes, a tag that one configured network has not recorded; fails with requireAllNetworks", async () => {
    const fixture = await artifactFixture();
    assertGitOk(runGit(["init"], { cwd: fixture.directory }), "init");
    assertGitOk(runGit(["config", "user.email", "gpa@test.local"], { cwd: fixture.directory }), "email");
    assertGitOk(runGit(["config", "user.name", "GPA"], { cwd: fixture.directory }), "name");
    assertGitOk(runGit(["add", "."], { cwd: fixture.directory }), "add");
    assertGitOk(runGit(["commit", "-m", "fixture"], { cwd: fixture.directory }), "commit");
    assertGitOk(runGit(["tag", tag], { cwd: fixture.directory }), "tag");
    const treeHash = runGit(["rev-parse", `${tag}^{tree}`], { cwd: fixture.directory }).stdout.trim();

    const reverifyOptions = {
      repoRoot,
      gitRepo: fixture.directory,
      projectId,
      networks: ["alpha", "beta"],
      listAnchors: async (network: string) =>
        network === "alpha"
          ? [{ network, kind: 0, ref: tag, treeHash: treeHashToBytes32(treeHash), revision: 1 }]
          : [],
    };
    const result = await reverifyProject(reverifyOptions);
    expect(result.status).to.equal("pass");
    const strict = await reverifyProject({ ...reverifyOptions, requireAllNetworks: true });
    expect(strict.status).to.equal("fail");
    expect(result.items).to.deep.include({
      network: "beta",
      kind: 0,
      ref: tag,
      anchoredTreeHash: "",
      currentTreeHash: null,
      status: "missing_anchor",
      detail: "Configured network has no corresponding anchor",
    });
  });

  it("treats a branch snapshot as ok while its recorded states stay in history, and rewritten when one leaves", async () => {
    const repo = await fs.promises.mkdtemp(path.join(os.tmpdir(), "gpa-snapshot-"));
    const git = (...args: string[]) => assertGitOk(runGit(args, { cwd: repo }), args.join(" "));
    git("init", "-q", "-b", "main");
    git("config", "user.email", "gpa@test.local");
    git("config", "user.name", "GPA");
    fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
    git("add", ".");
    git("commit", "-q", "-m", "one");
    const first = runGit(["rev-parse", "main^{tree}"], { cwd: repo }).stdout.trim();
    fs.writeFileSync(path.join(repo, "a.txt"), "two\n");
    git("commit", "-q", "-am", "two");
    const second = runGit(["rev-parse", "main^{tree}"], { cwd: repo }).stdout.trim();
    fs.writeFileSync(path.join(repo, "a.txt"), "three\n");
    git("commit", "-q", "-am", "three: ordinary work after the last snapshot");

    const snapshots = [first, second].map((tree, i) => ({
      network: "alpha",
      kind: 1,
      ref: "main",
      treeHash: treeHashToBytes32(tree),
      revision: i + 1,
    }));
    const options = { repoRoot, gitRepo: repo, projectId, networks: ["alpha"], listAnchors: async () => snapshots };

    const moving = await reverifyProject(options);
    expect(moving.status).to.equal("pass");
    expect(moving.items[0].status).to.equal("ok");
    expect(moving.items[0].detail).to.equal("2 recorded snapshots in the branch history");

    // Rewrite history so the second recorded state is no longer on main.
    git("reset", "-q", "--hard", "HEAD~2");
    fs.writeFileSync(path.join(repo, "a.txt"), "rewritten\n");
    git("commit", "-q", "-am", "rewritten");
    const rewritten = await reverifyProject(options);
    expect(rewritten.status).to.equal("fail");
    expect(rewritten.items[0].status).to.equal("rewritten");
    expect(rewritten.items[0].detail).to.contain(second);
  });

  it("preserves archive modes when manifest extras are excluded", async () => {
    const repository = await fs.promises.mkdtemp(path.join(os.tmpdir(), "gpa-archive-manifest-"));
    fs.mkdirSync(path.join(repository, "tools"));
    fs.writeFileSync(path.join(repository, "README.md"), "archive fixture\n");
    fs.writeFileSync(path.join(repository, "tools", "run.sh"), "#!/bin/sh\necho ok\n");
    fs.writeFileSync(path.join(repository, "generated.txt"), "generated\n");
    assertGitOk(runGit(["init"], { cwd: repository }), "init");
    assertGitOk(runGit(["config", "user.email", "gpa@test.local"], { cwd: repository }), "email");
    assertGitOk(runGit(["config", "user.name", "GPA"], { cwd: repository }), "name");
    assertGitOk(runGit(["add", "."], { cwd: repository }), "add");
    assertGitOk(runGit(["update-index", "--chmod=+x", "tools/run.sh"], { cwd: repository }), "chmod");
    assertGitOk(runGit(["commit", "-m", "archive"], { cwd: repository }), "commit");
    assertGitOk(runGit(["tag", tag], { cwd: repository }), "tag");

    const archivePath = path.join(repository, "fixture.tar");
    assertGitOk(
      runGit(["archive", "--format=tar", "-o", archivePath, tag], { cwd: repository }),
      "archive"
    );
    assertGitOk(runGit(["rm", "generated.txt"], { cwd: repository }), "remove extra");
    assertGitOk(runGit(["commit", "-m", "without extra"], { cwd: repository }), "commit expected");
    const expectedArchivePath = path.join(repository, "expected.tar");
    assertGitOk(
      runGit(["archive", "--format=tar", "-o", expectedArchivePath, "HEAD"], { cwd: repository }),
      "expected archive"
    );
    const expected = await hashArchive(expectedArchivePath);

    const report = await verifyArtifact({
      artifact: archivePath,
      projectId,
      tag,
      repoRoot,
      manifest: {
        schemaVersion: 1,
        projectId,
        extras: [{ path: "generated.txt", reason: "generated output", source: "test" }],
      },
      networks: ["alpha"],
      fetchAnchor: async () => anchor(expected.treeHashHex, ethers.ZeroHash),
    });

    expect(report.computedTreeHash).to.equal(expected.treeHashHex);
    // A schema 1 manifest records no digests, so the declared path is not content-checked.
    expect(report.status).to.equal("pass_with_unchecked_extras");
    expect(report.usedExtras).to.deep.equal(["generated.txt"]);
    await expected.cleanup();
  });
});
