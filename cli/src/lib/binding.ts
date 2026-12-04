import { ethers } from "ethers";
import { getReadContract } from "./chain";

/**
 * Repository URL binding. A maintainer claims the project ID derived from the repository URL
 * on the registry, with the label "alias:<projectId>", from the key that owns that project.
 * Registration is first come, first served and cannot be changed, so a user's tool can find
 * the project from the URL alone, even if the repository has been replaced or its manifest
 * removed. No contract change is needed.
 */

export const ALIAS_PREFIX = "alias:";

/** One canonical form of a repository URL, so https, ssh and scp-style spellings agree. */
export function normaliseRepoUrl(url: string): string {
  let u = url.trim().replace(/^git\+/, "");
  const scp = /^[^/@:]+@([^/:]+):(.+)$/.exec(u); // git@host:owner/repo
  if (scp) u = `${scp[1]}/${scp[2]}`;
  else u = u.replace(/^[a-z]+:\/\//i, "").replace(/^[^/@]*@/, ""); // scheme and user
  return u.replace(/\.git\/?$/, "").replace(/\/+$/, "").toLowerCase();
}

/** The registry ID a repository URL is bound under. */
export function repoBindingId(url: string): string {
  return ethers.keccak256(ethers.toUtf8Bytes(`repo:${normaliseRepoUrl(url)}`));
}

export interface BindingResult {
  network: string;
  /** The project the URL is bound to, or "" when nothing is bound on this network. */
  projectId: string;
  owner: string;
}

/** Reads the binding for a URL on one network and checks that its owner owns the target. */
export async function readBinding(repoRoot: string, network: string, url: string): Promise<BindingResult> {
  const { contract } = getReadContract(repoRoot, network);
  return readBindingFrom(contract as unknown as { getProject(id: string): Promise<unknown> }, network, url);
}

/** As readBinding, against a registry contract the caller already holds. */
export async function readBindingFrom(
  contract: { getProject(id: string): Promise<unknown> },
  network: string,
  url: string
): Promise<BindingResult> {
  const id = repoBindingId(url);
  const [owner, label] = (await contract.getProject(id)) as [string, string];
  if (owner === ethers.ZeroAddress) return { network, projectId: "", owner };
  if (!label.startsWith(ALIAS_PREFIX)) return { network, projectId: id.toLowerCase(), owner };
  const target = label.slice(ALIAS_PREFIX.length).toLowerCase();
  const [targetOwner] = (await contract.getProject(target)) as [string, string];
  if (targetOwner.toLowerCase() !== owner.toLowerCase()) {
    throw new Error(
      `binding for ${normaliseRepoUrl(url)} on ${network} names a project its owner does not own`
    );
  }
  return { network, projectId: target, owner };
}

/** The single project bound to a URL across networks; "" if none; an error if they disagree. */
export async function resolveBinding(repoRoot: string, networks: string[], url: string): Promise<string> {
  const found = new Set<string>();
  for (const network of networks) {
    const r = await readBinding(repoRoot, network, url);
    if (r.projectId) found.add(r.projectId);
  }
  if (found.size > 1) throw new Error(`networks disagree on the project bound to ${normaliseRepoUrl(url)}`);
  return found.size ? [...found][0] : "";
}
