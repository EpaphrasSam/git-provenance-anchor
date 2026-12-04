import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import micromatch from "micromatch";
import {
  bytes32ToTreeHashHex,
  hashArtifact,
  hashGitRef,
  treeHashToBytes32,
  type TreeHashResult,
} from "./git-tree";
import {
  MANIFEST_FILE,
  loadManifest,
  parseManifest,
  resolveExtraPaths,
  tryLoadManifest,
  type ProvenanceManifest,
} from "./manifest";
import {
  fetchAnchor,
  KIND_SNAPSHOT,
  KIND_TAG,
  listAnchorsFromEvents,
  loadDeployments,
  type AnchorView,
} from "./chain";
import { assertGitOk, gitTreeHash, runGit } from "./git-exec";

/**
 * Verification outcomes.
 *
 * - pass: the artifact's tree hash equals the release record on every configured network.
 * - pass_with_extras: it matches after removing declared generated files, and every
 *   declared file matched its recorded SHA-256 digest (manifest schema 2).
 * - pass_with_unchecked_extras: it matches after removing declared paths from a schema 1
 *   manifest, which records no digests, so those paths were not content-checked.
 * - superseded: the release record was written more than once, a later revision records a
 *   different tree from the first, and the verifier did not allow that tag to move. The report
 *   shows the first and latest records. A record written more than once with the same tree
 *   (for example by two CI platforms under 1.x) is not superseded: the release never moved.
 *   Its SBOM may differ between revisions, and an SBOM matching any of them is accepted.
 * - fail: anything else (content mismatch, missing record, networks disagree, SBOM mismatch,
 *   a declared file that does not match its digest).
 */
export type VerifyStatus =
  | "pass"
  | "pass_with_extras"
  | "pass_with_unchecked_extras"
  | "superseded"
  | "fail";

export interface RecordHistory {
  revisions: number;
  firstTreeHash: string;
  latestTreeHash: string;
  /** True when some revision records a different tree from the first, or the first is unknown. */
  treeChanged: boolean;
  /** SBOM hashes of revisions that record the first tree (lower-case bytes32). */
  sameTreeSbomHashes: string[];
}

export interface NetworkAnchorResult {
  network: string;
  address: string;
  chainId: number;
  anchor: AnchorView;
  matchesComputed: boolean | null;
  matchesSbom: boolean | null;
  /** Present only when the record has more than one revision. */
  history: RecordHistory | null;
  /** Whether the artifact matches the first revision, when the record has more than one. */
  matchesFirst: boolean | null;
}

export interface ExtraDigestCheck {
  path: string;
  expected: string;
  actual: string | null;
  ok: boolean;
}

export interface VerifyReport {
  status: VerifyStatus;
  projectId: string;
  tag: string;
  computedTreeHash: string;
  computedBytes32: string;
  sbomPath: string | null;
  computedSbomHash: string | null;
  usedExtras: string[];
  extraDigests: ExtraDigestCheck[];
  manifestSource: "artifact" | "local" | "none";
  lfsPointers: string[];
  networks: NetworkAnchorResult[];
  superseded: boolean;
  allowedMove: boolean;
  message: string;
}

export type HistoryLister = (
  network: string,
  ref: string
) => Promise<Array<{ revision: number; treeHash: string; sbomHash?: string }>>;

export function isMoveAllowed(tag: string, allowMoved: string[] | undefined): boolean {
  if (!allowMoved || allowMoved.length === 0) return false;
  return micromatch.isMatch(tag, allowMoved);
}

function sha256File(filePath: string): string | null {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
    return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  } catch {
    return null;
  }
}

export async function verifyArtifact(options: {
  artifact?: string;
  gitRef?: string;
  gitRepo?: string;
  projectId: string;
  tag: string;
  repoRoot: string;
  manifest?: ProvenanceManifest | null;
  networks?: string[];
  sbomPath?: string;
  /** Tag globs the verifier accepts as deliberately movable (for example "v1"). */
  allowMoved?: string[];
  /**
   * Treat a configured network that holds no record as a failure. Off by default: a network
   * without a record is not evidence of tampering, since a matching record cannot be written
   * without the project's key, and every network that does hold one must still agree.
   */
  requireAllNetworks?: boolean;
  fetchAnchor?: typeof fetchAnchor;
  listHistory?: HistoryLister;
}): Promise<VerifyReport> {
  const manifest =
    options.manifest === undefined
      ? tryLoadManifest(options.repoRoot)
      : options.manifest;

  const deployments = loadDeployments(options.repoRoot);
  const networks =
    options.networks ??
    manifest?.networks ??
    [...deployments.keys()];

  if (networks.length === 0) {
    throw new Error("No networks to query: add deployments/ records or pass --network");
  }

  const resolvedSbomPath = options.sbomPath ? fs.realpathSync(options.sbomPath) : null;
  const computedSbomHash = resolvedSbomPath
    ? `0x${crypto.createHash("sha256").update(fs.readFileSync(resolvedSbomPath)).digest("hex")}`
    : null;
  const full = options.gitRef
    ? await hashGitRef(options.gitRepo ?? options.repoRoot, options.gitRef)
    : await hashArtifact(options.artifact!);
  try {
    // The manifest that travels inside an artifact is part of the recorded tree, so once the
    // tree matches, its declarations (and their digests) are authenticated by the record.
    // A manifest supplied by the verifier is only a fallback for artifacts without one.
    let extrasManifest: ProvenanceManifest | null = manifest ?? null;
    let manifestSource: VerifyReport["manifestSource"] = manifest ? "local" : "none";
    const contentRoot = "contentRoot" in full ? (full as { contentRoot: string }).contentRoot : null;
    if (options.gitRef && full.paths.includes(MANIFEST_FILE)) {
      // A Git ref has no files on disk: read the manifest from the ref's own tree, not from
      // whatever happens to be checked out (or nothing, in a bare repository).
      const shown = runGit(["show", `${options.gitRef}:${MANIFEST_FILE}`], {
        cwd: path.resolve(options.gitRepo ?? options.repoRoot),
      });
      assertGitOk(shown, `read ${MANIFEST_FILE} from ${options.gitRef}`);
      extrasManifest = parseManifest(shown.stdout, `${options.gitRef}:${MANIFEST_FILE}`);
      manifestSource = "artifact";
    } else if (contentRoot && full.paths.includes(MANIFEST_FILE)) {
      extrasManifest = loadManifest(path.join(contentRoot, MANIFEST_FILE));
      manifestSource = "artifact";
    }
    if (extrasManifest?.extras?.some((e) => e.path.replace(/\\/g, "/") === MANIFEST_FILE)) {
      throw new Error(`${MANIFEST_FILE} cannot be declared as a generated file`);
    }

    const excludeResolved = resolveExtraPaths(full.paths, extrasManifest?.extras);
    let computed: TreeHashResult = full;
    let usedExtras: string[] = [];
    let extraDigests: ExtraDigestCheck[] = [];

    const fullBytes32 = treeHashToBytes32(full.treeHashHex);

    const networkResults: NetworkAnchorResult[] = [];
    for (const network of networks) {
      const anchor = await (options.fetchAnchor ?? fetchAnchor)(
        options.repoRoot,
        network,
        options.projectId,
        KIND_TAG,
        options.tag
      );
      networkResults.push({
        network,
        address: anchor.address,
        chainId: anchor.chainId,
        anchor,
        matchesComputed: null,
        matchesSbom: anchor.present && computedSbomHash !== null
          ? anchor.sbomHash.toLowerCase() === computedSbomHash
          : null,
        history: null,
        matchesFirst: null,
      });
    }

    // Records written more than once: read their history so the first record is visible.
    const listHistory: HistoryLister =
      options.listHistory ??
      (async (network, ref) =>
        (await listAnchorsFromEvents(options.repoRoot, network, options.projectId))
          .filter((e) => e.kind === KIND_TAG && e.ref === ref)
          .map((e) => ({ revision: e.revision, treeHash: e.treeHash, sbomHash: e.sbomHash })));
    for (const n of networkResults) {
      if (!n.anchor.present || n.anchor.revision <= 1) continue;
      const events = await listHistory(n.network, options.tag);
      const first = events.find((e) => e.revision === 1);
      const firstTree = first ? first.treeHash.toLowerCase() : "";
      const treeChanged =
        !first ||
        events.some((e) => e.treeHash.toLowerCase() !== firstTree) ||
        n.anchor.treeHash.toLowerCase() !== firstTree;
      n.history = {
        revisions: n.anchor.revision,
        firstTreeHash: first ? bytes32ToTreeHashHex(first.treeHash) : "",
        latestTreeHash: bytes32ToTreeHashHex(n.anchor.treeHash),
        treeChanged,
        sameTreeSbomHashes: events
          .filter((e) => e.treeHash.toLowerCase() === firstTree && e.sbomHash)
          .map((e) => e.sbomHash!.toLowerCase()),
      };
      // Same tree in every revision: an SBOM recorded by any of them identifies this release.
      if (!treeChanged && computedSbomHash !== null && n.matchesSbom === false) {
        n.matchesSbom = n.history.sameTreeSbomHashes.includes(computedSbomHash.toLowerCase());
      }
    }
    const allowedMove = isMoveAllowed(options.tag, options.allowMoved);
    const treeMoved = networkResults.some((n) => n.history?.treeChanged === true);
    const rewrittenSameTree = networkResults.filter(
      (n) => n.history !== null && !n.history.treeChanged
    );
    const superseded = treeMoved && !allowedMove;

    const base = {
      projectId: options.projectId,
      tag: options.tag,
      sbomPath: resolvedSbomPath,
      computedSbomHash,
      manifestSource,
      lfsPointers: full.lfsPointers,
      networks: networkResults,
      superseded,
      allowedMove,
    };

    const finish = (report: Omit<VerifyReport, keyof typeof base> & Partial<VerifyReport>): VerifyReport => {
      const out: VerifyReport = { ...base, ...report } as VerifyReport;
      const unrecorded = networkResults.filter((n) => !n.anchor.present);
      if (!options.requireAllNetworks && unrecorded.length > 0 && unrecorded.length < networkResults.length && out.status !== "fail") {
        out.message +=
          `; recorded on ${networkResults.length - unrecorded.length} of ${networkResults.length} networks` +
          ` (no record on ${unrecorded.map((n) => n.network).join(", ")})`;
      }
      if (!superseded) {
        if (allowedMove && treeMoved && out.status !== "fail") {
          out.message += `; ${options.tag} was re-recorded and is accepted as movable (--allow-moved)`;
        }
        if (rewrittenSameTree.length > 0 && out.status !== "fail") {
          const revisions = Math.max(...rewrittenSameTree.map((n) => n.history!.revisions));
          out.message +=
            `; the record was written ${revisions} times on ` +
            `${rewrittenSameTree.map((n) => n.network).join(", ")}, always with the same tree`;
        }
        return out;
      }
      for (const n of networkResults) {
        if (n.history && n.history.firstTreeHash) {
          n.matchesFirst = n.history.firstTreeHash === out.computedTreeHash;
        }
      }
      const withHistory = networkResults.filter((n) => n.history?.treeChanged === true);
      const revisions = Math.max(...withHistory.map((n) => n.history!.revisions));
      const matchesFirst = withHistory.every((n) => n.matchesFirst === true);
      const matchesLatest = withHistory.every((n) => n.matchesComputed === true);
      const where = matchesFirst
        ? "the artifact matches the first record, and later revisions differ"
        : matchesLatest
          ? "the artifact matches only a later revision, not the first record"
          : "the artifact matches neither the first nor the latest record";
      out.status = "superseded";
      out.message =
        `The release record for ${options.tag} was written ${revisions} times on ` +
        `${withHistory.map((n) => n.network).join(", ")}; ${where}`;
      return out;
    };

    const present = networkResults.filter((n) => n.anchor.present);
    if (present.length === 0) {
      return finish({
        status: "fail",
        computedTreeHash: full.treeHashHex,
        computedBytes32: fullBytes32,
        usedExtras: [],
        extraDigests: [],
        message: `No anchor found for tag ${options.tag} on any network`,
      });
    }

    const expectedHexes = new Set(
      present.map((n) => bytes32ToTreeHashHex(n.anchor.treeHash))
    );
    const absent = networkResults.filter((n) => !n.anchor.present);
    const missing = options.requireAllNetworks ? absent : [];
    const sbomMismatch = present.filter((n) => n.matchesSbom === false);

    const matchFull = expectedHexes.has(full.treeHashHex);
    if (matchFull || (superseded && excludeResolved.matched.length === 0)) {
      for (const n of networkResults) {
        if (n.anchor.present) {
          n.matchesComputed =
            bytes32ToTreeHashHex(n.anchor.treeHash) === full.treeHashHex;
        }
      }
      const disagree = present.some(
        (n) => bytes32ToTreeHashHex(n.anchor.treeHash) !== full.treeHashHex
      );
      return finish({
        status: !matchFull || disagree || missing.length > 0 || sbomMismatch.length > 0 ? "fail" : "pass",
        computedTreeHash: full.treeHashHex,
        computedBytes32: fullBytes32,
        usedExtras: [],
        extraDigests: [],
        message: matchFull
          ? verificationMessage({
              disagree,
              missing,
              sbomMismatch,
              success: "Artifact tree hash matches the on-chain anchor",
            })
          : "Artifact tree hash does not match the latest on-chain anchor",
      });
    }

    if (excludeResolved.matched.length > 0) {
      const exclude = new Set(excludeResolved.matched);
      for (const extra of extrasManifest?.extras ?? []) {
        const p = extra.path.replace(/\\/g, "/").replace(/\/\*\*$/, "").replace(/\*$/, "");
        if (p && !/[$*?[\]{}]/.test(extra.path)) {
          exclude.add(p);
        }
      }
      const adjusted = options.gitRef
        ? await hashGitRef(options.gitRepo ?? options.repoRoot, options.gitRef, {
            excludePaths: exclude,
          })
        : await hashArtifact(options.artifact!, { excludePaths: exclude });
      computed = adjusted;
      usedExtras = excludeResolved.matched;
      if (adjusted.cleanup) await adjusted.cleanup();
    }

    const matchStripped = expectedHexes.has(computed.treeHashHex);
    for (const n of networkResults) {
      if (n.anchor.present) {
        n.matchesComputed =
          bytes32ToTreeHashHex(n.anchor.treeHash) === computed.treeHashHex;
      }
    }

    // Digests only mean something once the stripped tree, which contains the manifest, has
    // matched a record: the record is what authenticates the manifest that holds them.
    const firstMatches = superseded &&
      networkResults.some((n) => n.history?.firstTreeHash === computed.treeHashHex);
    if ((matchStripped || firstMatches) && usedExtras.length > 0 && extrasManifest?.schemaVersion === 2 && contentRoot) {
      const declared = new Map(
        (extrasManifest.extras ?? []).map((e) => [e.path.replace(/\\/g, "/"), e.sha256 ?? ""])
      );
      extraDigests = usedExtras.map((p) => {
        const expected = (declared.get(p) ?? "").toLowerCase();
        const actual = sha256File(path.join(contentRoot, p));
        return { path: p, expected, actual, ok: expected !== "" && actual === expected };
      });
    }

    if (matchStripped || firstMatches) {
      const disagree = present.some(
        (n) => bytes32ToTreeHashHex(n.anchor.treeHash) !== computed.treeHashHex
      );
      const badDigests = extraDigests.filter((d) => !d.ok);
      const unchecked = usedExtras.length > 0 && extrasManifest?.schemaVersion !== 2;
      const failed = !matchStripped || disagree || missing.length > 0 || sbomMismatch.length > 0 || badDigests.length > 0;
      const status: VerifyStatus = failed
        ? "fail"
        : unchecked
          ? "pass_with_unchecked_extras"
          : "pass_with_extras";
      const failures = badDigests.map((d) =>
        d.actual === null
          ? `Declared file ${d.path} is not a regular file`
          : `Declared file ${d.path} does not match its recorded digest`
      );
      const summary = verificationMessage({
        disagree,
        missing,
        sbomMismatch,
        success: unchecked
          ? `Artifact matches after allowing ${usedExtras.length} declared path(s); a schema 1 manifest records no digests, so their contents were not checked`
          : `Artifact matches after allowing ${usedExtras.length} declared file(s), each matching its recorded digest`,
      });
      return finish({
        status,
        computedTreeHash: computed.treeHashHex,
        computedBytes32: treeHashToBytes32(computed.treeHashHex),
        usedExtras,
        extraDigests,
        message: failures.length > 0 ? failures.join("; ") : summary,
      });
    }

    return finish({
      status: "fail",
      computedTreeHash: computed.treeHashHex,
      computedBytes32: treeHashToBytes32(computed.treeHashHex),
      usedExtras,
      extraDigests,
      message:
        "Artifact tree hash does not match any on-chain anchor (undeclared extras or content mismatch)",
    });
  } finally {
    if (full.cleanup) await full.cleanup();
  }
}

function verificationMessage(options: {
  disagree: boolean;
  missing: NetworkAnchorResult[];
  sbomMismatch: NetworkAnchorResult[];
  success: string;
}): string {
  const failures: string[] = [];
  if (options.disagree) failures.push("Networks disagree on the anchored tree hash");
  if (options.missing.length > 0) {
    failures.push(`Missing anchor on configured network(s): ${options.missing.map((n) => n.network).join(", ")}`);
  }
  if (options.sbomMismatch.length > 0) {
    failures.push(`SBOM hash mismatch on configured network(s): ${options.sbomMismatch.map((n) => n.network).join(", ")}`);
  }
  return failures.length > 0 ? failures.join("; ") : options.success;
}

export interface ReverifyItem {
  network: string;
  kind: number;
  ref: string;
  anchoredTreeHash: string;
  currentTreeHash: string | null;
  status: "ok" | "moved" | "rewritten" | "missing_ref" | "missing_anchor" | "superseded" | "network_error";
  detail?: string;
  /** Present when a tag record has more than one revision. */
  revisions?: number;
  firstTreeHash?: string;
}

/**
 * A branch snapshot records the branch at one moment, and the branch is meant to move on.
 * What a snapshot protects is history: every recorded state should still be a commit in the
 * branch's history. Returns the branch's current tree and the set of trees in its history.
 */
function snapshotHistory(repo: string, ref: string): { current: string; trees: Set<string>; shallow: boolean } {
  for (const candidate of [ref, `origin/${ref}`]) {
    const log = runGit(["log", "--format=%T", candidate, "--"], { cwd: repo });
    if (log.status !== 0) continue;
    const trees = log.stdout.split(/\r?\n/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (trees.length === 0) continue;
    const shallow = runGit(["rev-parse", "--is-shallow-repository"], { cwd: repo }).stdout.trim() === "true";
    return { current: trees[0], trees: new Set(trees), shallow };
  }
  throw new Error(`branch ${ref} not found (tried ${ref} and origin/${ref})`);
}

export async function reverifyProject(options: {
  repoRoot: string;
  gitRepo: string;
  projectId: string;
  networks?: string[];
  /** Tag globs the verifier accepts as deliberately movable (for example "v1"). */
  allowMoved?: string[];
  /** Treat a tag recorded on some configured networks but not others as a failure. */
  requireAllNetworks?: boolean;
  listAnchors: (network: string) => Promise<
    Array<{ network: string; kind: number; ref: string; treeHash: string; revision: number }>
  >;
}): Promise<{ items: ReverifyItem[]; status: "pass" | "fail" }> {
  const deployments = loadDeployments(options.repoRoot);
  const networks = options.networks ?? [...deployments.keys()];
  const items: ReverifyItem[] = [];
  type Listed = { network: string; kind: number; ref: string; treeHash: string; revision: number };
  const anchorsByNetwork = new Map<string, Map<string, Listed>>();
  const firstByNetwork = new Map<string, Map<string, Listed>>();
  const treesByNetwork = new Map<string, Map<string, Set<string>>>();

  // Read every network at once; the slow part is each network's event log.
  const listings = await Promise.all(
    networks.map(async (network) => {
      try {
        return { network, listed: await options.listAnchors(network), error: null as unknown };
      } catch (err) {
        return { network, listed: [] as Listed[], error: err as unknown };
      }
    })
  );
  for (const { network, listed, error } of listings) {
    if (error) {
      const err = error;
      items.push({
        network,
        kind: KIND_TAG,
        ref: "*",
        anchoredTreeHash: "",
        currentTreeHash: null,
        status: "network_error",
        detail: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const latest = new Map<string, Listed>();
    const first = new Map<string, Listed>();
    const trees = new Map<string, Set<string>>();
    for (const a of listed) {
      const key = `${a.kind}:${a.ref}`;
      const prev = latest.get(key);
      if (!prev || a.revision >= prev.revision) latest.set(key, a);
      if (a.revision === 1) first.set(key, a);
      if (!trees.has(key)) trees.set(key, new Set());
      trees.get(key)!.add(a.treeHash.toLowerCase());
    }
    anchorsByNetwork.set(network, latest);
    firstByNetwork.set(network, first);
    treesByNetwork.set(network, trees);
  }

  const expectedKeys = new Set<string>();
  for (const latest of anchorsByNetwork.values()) {
    for (const key of latest.keys()) expectedKeys.add(key);
  }

  for (const network of networks) {
    const latest = anchorsByNetwork.get(network);
    if (!latest) continue;
    const keys = expectedKeys.size > 0 ? expectedKeys : new Set(["0:*"]);
    for (const key of keys) {
      const a = latest.get(key);
      if (!a) {
        const separator = key.indexOf(":");
        items.push({
          network,
          kind: Number(key.slice(0, separator)),
          ref: key.slice(separator + 1),
          anchoredTreeHash: "",
          currentTreeHash: null,
          status: "missing_anchor",
          detail: "Configured network has no corresponding anchor",
        });
        continue;
      }
      const anchored = bytes32ToTreeHashHex(a.treeHash);
      const firstRecord = firstByNetwork.get(network)?.get(key);
      // Superseded only if a later revision records a different tree (or the first is unknown).
      // The same tree written twice, as two CI platforms did under 1.x, is not a moved release.
      const treeChanged =
        !firstRecord || (treesByNetwork.get(network)?.get(key)?.size ?? 1) > 1;
      const supersededTag =
        a.kind === KIND_TAG &&
        a.revision > 1 &&
        treeChanged &&
        !isMoveAllowed(a.ref, options.allowMoved);
      const firstTreeHash = firstRecord ? bytes32ToTreeHashHex(firstRecord.treeHash) : "";
      if (a.kind === KIND_SNAPSHOT) {
        let history: ReturnType<typeof snapshotHistory>;
        try {
          history = snapshotHistory(options.gitRepo, a.ref);
        } catch (err) {
          items.push({
            network: a.network,
            kind: a.kind,
            ref: a.ref,
            anchoredTreeHash: anchored,
            currentTreeHash: null,
            status: "missing_ref",
            detail: err instanceof Error ? err.message : String(err),
          });
          continue;
        }
        const recorded = [...(treesByNetwork.get(network)?.get(key) ?? new Set([a.treeHash]))].map((t) =>
          bytes32ToTreeHashHex(t)
        );
        const absent = recorded.filter((t) => !history.trees.has(t));
        const count = recorded.length;
        items.push({
          network: a.network,
          kind: a.kind,
          ref: a.ref,
          anchoredTreeHash: anchored,
          currentTreeHash: history.current,
          status: absent.length === 0 ? "ok" : history.shallow ? "missing_ref" : "rewritten",
          detail:
            absent.length === 0
              ? `${count} recorded snapshot${count === 1 ? "" : "s"} in the branch history`
              : history.shallow
                ? `shallow clone; fetch the full history to check ${absent.length} recorded snapshot(s)`
                : `${absent.length} of ${count} recorded snapshot(s) no longer in the branch history: ${absent.join(", ")}`,
        });
        continue;
      }
      let current: string | null = null;
      try {
        current = gitTreeHash(options.gitRepo, a.ref, "windows");
      } catch (err) {
        items.push({
          network: a.network,
          kind: a.kind,
          ref: a.ref,
          anchoredTreeHash: anchored,
          currentTreeHash: null,
          status: "missing_ref",
          detail: err instanceof Error ? err.message : String(err),
          ...(supersededTag ? { revisions: a.revision, firstTreeHash } : {}),
        });
        continue;
      }
      if (supersededTag) {
        items.push({
          network: a.network,
          kind: a.kind,
          ref: a.ref,
          anchoredTreeHash: anchored,
          currentTreeHash: current,
          status: "superseded",
          revisions: a.revision,
          firstTreeHash,
          detail:
            `record written ${a.revision} times; current ` +
            (current === firstTreeHash
              ? "matches the first record"
              : current === anchored
                ? "matches only the latest record"
                : "matches neither the first nor the latest record"),
        });
        continue;
      }
      items.push({
        network: a.network,
        kind: a.kind,
        ref: a.ref,
        anchoredTreeHash: anchored,
        currentTreeHash: current,
        status: current === anchored ? "ok" : "moved",
      });
    }
  }

  // A tag that some networks have not recorded is reported, but is not a failure on its own:
  // every network that does hold a record has been compared above.
  const status = items.every(
    (i) => i.status === "ok" || (i.status === "missing_anchor" && i.ref !== "*" && !options.requireAllNetworks)
  )
    ? "pass"
    : "fail";
  return { items, status };
}
