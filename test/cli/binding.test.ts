import { expect } from "chai";
import { ethers } from "hardhat";
import { AnchorRegistry__factory } from "../../typechain-types";
import { ALIAS_PREFIX, normaliseRepoUrl, readBindingFrom, repoBindingId } from "../../cli/src/lib/binding";

describe("repository URL binding", () => {
  it("normalises https, ssh, scp-style and .git spellings to one form", () => {
    const forms = [
      "https://github.com/Owner/Repo",
      "https://github.com/owner/repo.git",
      "https://user@github.com/owner/repo/",
      "ssh://git@github.com/owner/repo.git",
      "git@github.com:owner/repo.git",
      "git+https://github.com/owner/repo",
    ];
    for (const f of forms) expect(normaliseRepoUrl(f)).to.equal("github.com/owner/repo");
    expect(new Set(forms.map(repoBindingId)).size).to.equal(1);
    expect(repoBindingId("https://github.com/owner/other")).to.not.equal(repoBindingId(forms[0]));
  });

  it("resolves an alias registered by the project's owner, and is first come, first served", async () => {
    const [owner, attacker] = await ethers.getSigners();
    const registry = await new AnchorRegistry__factory(owner).deploy();
    const project = ethers.id("bound/project");
    const url = "https://github.com/owner/repo";
    await registry.registerProject(project, "bound/project");

    expect((await readBindingFrom(registry, "local", url)).projectId).to.equal("");
    await registry.registerProject(repoBindingId(url), `${ALIAS_PREFIX}${project}`);
    const bound = await readBindingFrom(registry, "local", url);
    expect(bound.projectId).to.equal(project.toLowerCase());
    expect(bound.owner).to.equal(owner.address);

    await expect(
      registry.connect(attacker).registerProject(repoBindingId(url), `${ALIAS_PREFIX}${ethers.id("evil")}`)
    ).to.be.revertedWithCustomError(registry, "ProjectAlreadyRegistered");
  });

  it("rejects an alias whose owner does not own the target project", async () => {
    const [owner, attacker] = await ethers.getSigners();
    const registry = await new AnchorRegistry__factory(owner).deploy();
    const project = ethers.id("victim/project");
    const url = "https://github.com/victim/repo";
    await registry.registerProject(project, "victim/project");
    // The attacker claims the URL first but points it at a project they do not own.
    await registry.connect(attacker).registerProject(repoBindingId(url), `${ALIAS_PREFIX}${project}`);
    let error = "";
    await readBindingFrom(registry, "local", url).catch((e: Error) => (error = e.message));
    expect(error).to.include("names a project its owner does not own");
  });
});
