#!/usr/bin/env node
// The framework's check inside Git. Git runs this file, through the small wrappers next to
// it, as its reference-transaction hook (every ref update, including clone and fetch) and as
// a server's pre-receive hook (every push). Each incoming release tag is compared with its
// release record; a tag that points to a different tree, or whose record was rewritten, makes
// Git refuse the whole update.
//
// Install with `gpa hooks install --global` (every repository) or `gpa clone <url>` (one).
// Settings are ordinary `git config` keys:
//   gpa.<url>.project   project ID pinned for a remote URL (url-matched, like http.<url>.*)
//   gpa.network         network to check (repeatable; default: Arbitrum One, OP Mainnet, zkSync Era)
//   gpa.requireRecord   true: refuse a release tag that has no record (default: warn)
//   gpa.requireAllNetworks  true: refuse a tag that some network has not recorded
//   gpa.allowMoved      glob of tags meant to move, e.g. v1 (repeatable)
//   gpa.failClosed      false: let a tag through, with a warning, when no network can be read
//                       (default: refuse, since a check that cannot run must not pass)
//   gpa.timeout         seconds before giving up on the chain altogether (default 60)
//   gpa.networkTimeout  seconds one network may take before it counts as unreadable (default 20)
//   gpa.checkMissing    true: after a clone, list recorded releases the clone lacks (slow:
//                       it reads every network's event log; off by default)
//   gpa.skip            true: do nothing
// Without a pin, the project comes from the on-chain binding for the remote URL, then the ID
// this clone saved at its first clone, then the incoming tags' manifests (trust on first use).
"use strict";
const { execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

// The package this hook ships in; GPA_PACKAGE points it at another copy (for development).
const GPA = process.env.GPA_PACKAGE || path.join(__dirname, "..");
const chain = require(path.join(GPA, "dist/lib/chain.js"));
const { treeHashToBytes32 } = require(path.join(GPA, "dist/lib/git-tree.js"));
const { isMoveAllowed } = require(path.join(GPA, "dist/lib/verify.js"));

const ZERO = /^0+$/;
// A release tag as Git stores it (refs/tags/v1) or as some tools mirror it under a remote
// (Cargo's Git command-line fetch writes refs/remotes/origin/tags/v1).
function tagName(ref) {
  if (ref.startsWith("refs/tags/")) return ref.slice("refs/tags/".length);
  const m = /^refs\/remotes\/[^/]+\/tags\/(.+)$/.exec(ref);
  return m ? m[1] : null;
}
const git = (args) => {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
const gitAll = (key) => git(["config", "--get-all", key]).split("\n").filter(Boolean);
let transcript = "";
const say = (msg) => {
  const line = `gpa: ${msg}\n`;
  transcript += line;
  process.stderr.write(line);
};
// Git runs this hook twice on one clone with the same tag list. The second run repeats
// the decision instead of reading the chain again.
function cacheFile(material) {
  const id = crypto.createHash("sha256").update(material).digest("hex").slice(0, 24);
  return path.join(os.tmpdir(), `gpa-hook-${id}`);
}
function loadCache(material) {
  try {
    const p = cacheFile(material);
    const st = fs.statSync(p);
    if (Date.now() - st.mtimeMs > 4000) return null;
    const text = fs.readFileSync(p, "utf8");
    const nl = text.indexOf("\n");
    const code = Number(text.slice(0, nl));
    if (!Number.isInteger(code)) return null;
    process.stderr.write(text.slice(nl + 1));
    return code;
  } catch {
    return null;
  }
}
function saveCache(material, code) {
  if (!material || transcript.includes("could not read")) return;
  try {
    fs.writeFileSync(cacheFile(material), `${code}\n${transcript}`);
  } catch {}
}

// One connection per network for the whole run. ethers batches calls made together into one
// HTTP request, so checking every tag at once costs a few requests per network, not one per tag.
const readers = new Map();
function reader(repoRoot, network) {
  if (readers.has(network)) return readers.get(network);
  const { ethers } = require(require.resolve("ethers", { paths: [GPA] }));
  const deployment = chain.loadDeployments(repoRoot).get(network);
  if (!deployment) throw new Error(`no deployment record for ${network}`);
  const provider = new ethers.JsonRpcProvider(chain.rpcFor(network), deployment.chainId, {
    staticNetwork: ethers.Network.from(deployment.chainId),
    // OP's public endpoint answers 413 once a JSON-RPC batch gets large. A small batch
    // still collapses calls made in the same tick into a few requests.
    batchMaxCount: 4,
    batchStallTime: 1,
  });
  const contract = new ethers.Contract(deployment.address, chain.ANCHOR_REGISTRY_ABI, provider);
  const r = { contract, provider, deployment };
  readers.set(network, r);
  return r;
}

let projectKnown = false;
// GPA_DEBUG=1 prints how long each step took, to find where a slow clone spends its time.
const T0 = Date.now();
const dbg = (msg) => {
  if (process.env.GPA_DEBUG) process.stderr.write(`gpa[debug +${Date.now() - T0} ms] ${msg}\n`);
};
// One network that stops answering must not hold up the others: give each network its own
// limit (gpa.networkTimeout, default 20 s); a network that misses it counts as unreadable,
// and the networks that answered decide.
const NETWORK_LIMIT = Number(git(["config", "gpa.networkTimeout"]) || "20") * 1000;
function withLimit(promise, what) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}: no answer within ${NETWORK_LIMIT / 1000} s`)), NETWORK_LIMIT);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Public RPC endpoints rate-limit; retry those errors with back-off instead of giving up.
const TRANSIENT = /32016|32005|429|rate|exceeded|too many|timeout|ECONNRESET|ETIMEDOUT|missing revert data|failed to detect network/i;
async function retry(fn) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 6 || !TRANSIENT.test(String(e && e.message ? e.message : e))) throw e;
      await sleep(Math.min(16000, 500 * 2 ** i));
    }
  }
}

// The first revision of a record that was written more than once. The contract keeps only the
// latest, so the first comes from the event log. Rather than walk the whole chain from the
// deployment block, find the block of the latest revision from its timestamp (binary search)
// and walk backwards from there until revision 1 appears. Results are cached per run.
const firstCache = new Map();
const stampCache = new Map();
const tipCache = new Map();
async function stampOf(provider, network, n) {
  const key = `${network}:${n}`;
  if (stampCache.has(key)) return stampCache.get(key);
  const ts = Number((await retry(() => provider.getBlock(n))).timestamp);
  stampCache.set(key, ts);
  return ts;
}
async function tipOf(provider, network) {
  if (!tipCache.has(network)) tipCache.set(network, retry(() => provider.getBlockNumber()));
  return tipCache.get(network);
}
// Smallest block whose timestamp is later than `ts`. Interpolation uses the chain's
// own block times, then a short binary search confirms the same block a linear scan of
// the whole range would reach.
async function blockAfter(provider, network, lo, hi, ts) {
  let a = lo;
  let b = hi;
  let aTs = await stampOf(provider, network, a);
  let bTs = await stampOf(provider, network, b);
  if (bTs <= ts) return b;
  if (aTs > ts) return a;
  while (a + 1 < b) {
    let mid;
    if (b - a <= 32 || bTs <= aTs) mid = Math.floor((a + b) / 2);
    else {
      const guess = a + Math.floor(((b - a) * (ts - aTs)) / (bTs - aTs));
      mid = Math.min(b - 1, Math.max(a + 1, guess));
    }
    const midTs = await stampOf(provider, network, mid);
    if (midTs > ts) {
      b = mid;
      bTs = midTs;
    } else {
      a = mid;
      aTs = midTs;
    }
  }
  return b;
}
async function firstTree(repoRoot, network, projectId, tag, latestTs) {
  const key = `${network}|${tag}`;
  if (firstCache.has(key)) return firstCache.get(key);
  const tFirst = Date.now();
  const { contract, provider, deployment } = reader(repoRoot, network);
  const ts = Number(latestTs);
  const floor = Math.max(0, Number(deployment.blockNumber) || 0);
  const hi = await tipOf(provider, network);
  const lo = await blockAfter(provider, network, floor, hi, ts);
  const filter = contract.filters.AnchorSubmitted(projectId, chain.KIND_TAG);
  let to = lo;
  // Start small, since the revisions are usually close together, and double the window after
  // every step back, so a rewrite made months after the release costs tens of requests, not
  // thousands. If the provider refuses a window, halve it.
  let span = 2000;
  const MAX_SPAN = 50000;
  let first = null;
  while (to >= floor && first === null) {
    const from = Math.max(floor, to - span + 1);
    let logs;
    try {
      logs = await retry(() => contract.queryFilter(filter, from, to));
    } catch (e) {
      if (span > 500) { span = Math.floor(span / 2); continue; } // provider caps the range
      throw e;
    }
    for (const log of logs) {
      if (log.args.ref === tag && Number(log.args.revision) === 1) first = String(log.args.treeHash).toLowerCase();
    }
    to = from - 1;
    span = Math.min(MAX_SPAN, span * 2);
  }
  firstCache.set(key, first);
  dbg(`first revision of ${tag} on ${network}: ${first ? "found" : "not found"} in ${Date.now() - tFirst} ms`);
  return first;
}

// Compare one tag's new target with its record on one network.
async function checkNetwork(repoRoot, network, projectId, tag, computed, allowMoved) {
  const t = Date.now();
  const r = await withLimit(checkNetworkInner(repoRoot, network, projectId, tag, computed, allowMoved), network).catch(
    (e) => ({ network, state: "error", message: String(e && e.message ? e.message : e).split("\n")[0].slice(0, 100) })
  );
  dbg(`${tag} on ${network}: ${r.state} in ${Date.now() - t} ms`);
  return r;
}

async function checkNetworkInner(repoRoot, network, projectId, tag, computed, allowMoved) {
  try {
    const { contract } = reader(repoRoot, network);
    const a = chain.parseAnchor(await retry(() => contract.getAnchor(projectId, chain.KIND_TAG, tag)));
    if (!a.present) return { network, state: "none" };
    const latest = a.treeHash.toLowerCase();
    // A different tree is refused whatever the history, so the history is only read
    // when the tag matches a record that was written more than once.
    if (computed !== latest) return { network, state: "moved", latest };
    if (a.revision > 1 && !isMoveAllowed(tag, allowMoved)) {
      const first = await firstTree(repoRoot, network, projectId, tag, a.timestamp);
      // The record is known to have been rewritten; without its first revision we cannot
      // tell an honest double write from a rewrite, so this counts against the tag.
      if (first === null) return { network, state: "unconfirmed", latest };
      if (first !== latest) return { network, state: "superseded", latest, first };
    }
    return { network, state: "ok", revision: a.revision };
  } catch (e) {
    return { network, state: "error", message: String(e && e.message ? e.message : e).split("\n")[0].slice(0, 100) };
  }
}

const { normaliseRepoUrl: normaliseUrl, repoBindingId } = require(path.join(GPA, "dist/lib/binding.js"));

// On-chain repository binding: the maintainer claims keccak256("repo:" + URL) with the label
// "alias:<projectId>", from the key that owns that project. First claim wins and cannot be
// changed, so a user's tool can find the project from the URL alone, even if the repository
// has been replaced or its manifest removed.
async function bindingFor(url, repoRoot, networks) {
  const { ethers } = require(require.resolve("ethers", { paths: [GPA] }));
  const urlId = repoBindingId(url);
  const found = new Set();
  const bindings = await Promise.all(networks.map(async (n) => {
    try {
      const { contract } = reader(repoRoot, n);
      const [owner, label] = await withLimit(retry(() => contract.getProject(urlId)), n);
      return { n, owner, label, contract };
    } catch (e) {
      say(`could not read the repository binding on ${n}; continuing without it there`);
      return null;
    }
  }));
  for (const row of bindings) {
    if (!row) continue;
    const { n, owner, label, contract } = row;
    if (owner === ethers.ZeroAddress) continue;
    let id = urlId.toLowerCase();
    if (label.startsWith("alias:")) {
      const target = label.slice(6).toLowerCase();
      const [targetOwner] = await retry(() => contract.getProject(target));
      if (targetOwner.toLowerCase() !== owner.toLowerCase()) {
        throw new Error(`binding for ${normaliseUrl(url)} on ${n} names a project its owner does not own`);
      }
      id = target;
    }
    found.add(id);
  }
  if (found.size > 1) throw new Error(`networks disagree on the project bound to ${normaliseUrl(url)}`);
  return found.size ? [...found][0] : "";
}

// Which project the tags belong to, strongest source first: a pin for this remote, the
// on-chain binding for its URL, the ID this clone saved at first clone, the tags' manifests.
async function resolveProject(updates, repoRoot, networks, { readBinding = true } = {}) {
  const url = git(["config", "remote.origin.url"]);
  const pinned = url ? git(["config", "--get-urlmatch", "gpa.project", url]) : "";
  if (pinned) return { id: pinned, source: "pinned" };
  if (url && readBinding) {
    const tb = Date.now();
    const bound = await bindingFor(url, repoRoot, networks);
    dbg(`binding lookup: ${bound || "none"} in ${Date.now() - tb} ms`);
    if (bound) return { id: bound, source: "binding" };
  }
  const saved = git(["config", "--local", "gpa.project"]);
  if (saved) return { id: saved, source: "saved" };
  const ids = new Set();
  let packed = "";
  try {
    packed = execFileSync("git", ["cat-file", "--batch"], {
      input: updates.map(([, id]) => `${id}:.provenance-manifest.json`).join("\n") + "\n",
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });
  } catch {
    packed = "";
  }
  let rest = packed;
  while (rest) {
    const nl = rest.indexOf("\n");
    if (nl < 0) break;
    const header = rest.slice(0, nl);
    rest = rest.slice(nl + 1);
    if (header.endsWith(" missing")) continue;
    const size = Number(header.split(" ").pop());
    if (!Number.isFinite(size)) break;
    const body = rest.slice(0, size);
    rest = rest.slice(size + 1);
    try {
      const id = JSON.parse(body).projectId;
      if (id) ids.add(id.toLowerCase());
    } catch {}
  }
  if (ids.size === 0) return { id: "", source: "none" };
  if (ids.size > 1) return { id: "", source: "conflict", ids: [...ids] };
  return { id: [...ids][0], source: "manifest" };
}

async function main() {
  // The same check runs as a server's pre-receive hook (same stdin format, no state argument).
  const asPreReceive = path.basename(process.argv[1]) === "pre-receive";
  const state = asPreReceive ? "prepared" : process.argv[2];
  if (state !== "prepared" && state !== "committed") return 0;
  if (git(["config", "--bool", "gpa.skip"]) === "true") return 0;

  const input = require("fs").readFileSync(0, "utf8");
  const updates = input
    .split("\n")
    .map((l) => l.trim().split(" "))
    .filter((p) => p.length === 3 && tagName(p[2]) !== null && !ZERO.test(p[1]));
  if (updates.length === 0) return 0;

  const configured = gitAll("gpa.network");
  const repoRoot = chain.packageRoot();
  // Default to the production networks the framework records on; gpa.network overrides.
  const deployed = chain.loadDeployments(repoRoot);
  const production = ["arbitrumOne", "opMainnet", "zkSyncEra"].filter((n) => deployed.has(n));
  const networks = configured.length ? configured : production.length ? production : [...deployed.keys()];
  // The repeat-call cache is keyed on everything that can change the decision: the incoming
  // refs, the networks, every gpa.* setting, the remote URL and the repository being written.
  const cacheMaterial =
    state === "prepared" && process.env.GPA_HOOK_CACHE !== "off"
      ? [input, networks.join(","), git(["config", "--get-regexp", "^gpa\\."]).split("\n").filter((l) => !l.startsWith("gpa.project ")).join("\n"), git(["config", "remote.origin.url"]), git(["rev-parse", "--absolute-git-dir"])].join("\0")
      : "";
  dbg(`${state}: ${updates.length} tag(s), networks ${networks.join(", ")}`);
  if (cacheMaterial) {
    const hit = loadCache(cacheMaterial);
    dbg(`repeat-call cache: ${hit !== null ? "hit" : "miss"}`);
    if (hit !== null) return hit;
  }
  const done = (code) => {
    saveCache(cacheMaterial, code);
    return code;
  };
  const project = state === "committed" ? { source: "skip" } : await resolveProject(updates, repoRoot, networks);
  if (state === "committed") {
    // Saving the manifest's project needs no chain read: a binding, read first on every later
    // fetch, still outranks what is saved here.
    const p = await resolveProject(updates, repoRoot, networks, { readBinding: false });
    if (p.source === "manifest") git(["config", "--local", "gpa.project", p.id]);
    return 0;
  }
  if (project.source === "conflict") {
    say(`REFUSED: incoming tags name different projects (${project.ids.map((i) => i.slice(0, 10)).join(", ")})`);
    return done(1);
  }
  if (!project.id) return done(0); // no tag carries a manifest: not a project using the framework
  projectKnown = true;
  if (project.source === "manifest") say(`project ${project.id.slice(0, 10)}... read from the tags' manifest (trust on first use)`);
  if (project.source === "binding") say(`project ${project.id.slice(0, 10)}... found from the on-chain binding for this URL`);

  const requireRecord = git(["config", "--bool", "gpa.requireRecord"]) === "true";
  const allowMoved = gitAll("gpa.allowMoved");

  // One git process for every incoming tag, then every tag on every network at once.
  const trees = git(["rev-parse", ...updates.map(([, newId]) => `${newId}^{tree}`)]).split("\n");
  const checked = await Promise.all(
    updates.map(async ([, , ref], i) => {
      const tag = tagName(ref);
      const computed = treeHashToBytes32(trees[i] || "").toLowerCase();
      const results = await Promise.all(networks.map((n) => checkNetwork(repoRoot, n, project.id, tag, computed, allowMoved)));
      return { tag, results };
    })
  );
  const requireAll = git(["config", "--bool", "gpa.requireAllNetworks"]) === "true";
  let refused = 0;
  for (const { tag, results } of checked) {

    const states = new Set(results.map((r) => r.state));
    const failClosed = git(["config", "--bool", "gpa.failClosed"]) !== "false";
    for (const r of results) {
      if (r.state === "error") say(`${tag}: could not read ${r.network} (${r.message})`);
    }
    if (states.has("moved") || states.has("superseded") || states.has("unconfirmed")) {
      for (const r of results) {
        if (r.state === "unconfirmed") say(`${tag}: REFUSED on ${r.network}: record was written more than once and its first revision could not be found`);
        if (r.state === "moved") say(`${tag}: REFUSED on ${r.network}: tag points to a tree that is not the recorded one`);
        if (r.state === "superseded") say(`${tag}: REFUSED on ${r.network}: record was rewritten (superseded); first tree ${r.first.slice(26)}`);
      }
      refused++;
      continue;
    }
    const answered = results.filter((r) => r.state !== "error");
    if (answered.length === 0) {
      say(`${tag}: ${failClosed ? "REFUSED" : "warning"}, no network could be read`);
      if (failClosed) refused++;
      continue;
    }
    const ans = new Set(answered.map((r) => r.state));
    if (ans.size === 1 && ans.has("none")) {
      say(`${tag}: ${requireRecord ? "REFUSED" : "warning"}, no release record for this tag`);
      if (requireRecord) refused++;
      continue;
    }
    // A network without a record is not evidence of tampering: no one can write a matching
    // record without the project's key, so every network that has one has already agreed.
    // Projects that want every network to hold every record can set gpa.requireAllNetworks.
    const matched = answered.filter((r) => r.state === "ok").length;
    if (ans.has("none") && requireAll) {
      for (const r of answered) if (r.state === "none") say(`${tag}: REFUSED on ${r.network}: no record here (gpa.requireAllNetworks)`);
      refused++;
      continue;
    }
    // Some networks answered and agree; the rest could not be read. Those that answered decide,
    // unless the user asked for every network.
    if (answered.length < results.length && requireAll) {
      say(`${tag}: REFUSED, matches on ${matched} of ${results.length} networks and the rest could not be read`);
      refused++;
      continue;
    }
    say(`${tag}: matches its release record` + (matched < results.length ? ` on ${matched} of ${results.length} networks` : ""));
    continue;
  }
  if (refused > 0) {
    say(`${refused} tag(s) do not match the release record; Git will not write these refs`);
    return done(1);
  }
  return done(0);
}

// A chain that cannot be reached must not hang Git: give up after gpa.timeout seconds.
// Before the project is known the repository may not use the framework at all, so a slow
// network then lets the update through with a warning instead of refusing it.
const limit = Number(git(["config", "gpa.timeout"]) || "60") * 1000;
setTimeout(() => {
  const closed = projectKnown && git(["config", "--bool", "gpa.failClosed"]) !== "false";
  say(`${closed ? "REFUSED" : "warning"}: release record not readable within ${limit / 1000} s`);
  process.exit(closed ? 1 : 0);
}, limit).unref();

main().then(
  (code) => {
    dbg(`exit ${code}`);
    process.exit(code);
  },
  (err) => {
    const closed = git(["config", "--bool", "gpa.failClosed"]) !== "false";
    say(`${closed ? "REFUSED" : "warning"}: could not read the release record (${String(err && err.message ? err.message : err).split("\n")[0].slice(0, 120)})`);
    process.exit(closed ? 1 : 0);
  }
);
