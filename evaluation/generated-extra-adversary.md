# Generated files at declared paths

Collected 2026-12-04 with `git-provenance-anchor` 2.1.1. Local fixture only.
Raw ledger: `data/generated-extra-adversary.json`.
Reproduce: `npm run extras:adversary`. Stubbed on-chain tree hash. No live network.

Row 1b in `functional-validation.md` swaps content at a path that already exists
in the recorded Git tree. This record covers the case that row leaves open:
different bytes at a path the manifest declares as a generated file.

## Method

A temporary Git repository tracks `hello.txt` and its `.provenance-manifest.json`.
The manifest declares one generated file, `payload.txt`, which is not in Git. The
tag's tree is the recorded tree. Each release artifact contains the tracked files
plus `payload.txt`, and verification reads the manifest inside the artifact. That
manifest is part of the recorded tree, so a matching record authenticates it.

The same cases run twice: with a schema 1 manifest (path, reason, source) and with
a schema 2 manifest (the same fields plus the SHA-256 of the file's bytes).

| Artifact | `payload.txt` bytes | SHA-256 |
| --- | --- | --- |
| A, the declared bytes | `payload-one\n` | `d1c45e9e0a9b1710f41918f7f12a4316812dfaf0984612f0d176eb8f84b6b019` |
| B, other bytes | `payload-TWO\n` | `8a97baacc203526216dfca7758ce2a4a39a4c331672f10364b1ea8c283498fe0` |

Further cases: artifact B with its manifest rewritten to declare B's digest; an
extra file `other.txt` that the manifest does not declare; and a changed tracked
`hello.txt`.

## Result

| Case | Schema 1 | Schema 2 |
| --- | --- | --- |
| A, declared bytes | `pass_with_unchecked_extras` | `pass_with_extras` |
| B, other bytes at the declared path | `pass_with_unchecked_extras` | `fail`: declared file does not match its recorded digest |
| B with the manifest rewritten to match | `pass_with_unchecked_extras` | `fail`: tree differs from the record |
| Undeclared extra file | `fail` | `fail` |
| Tracked `hello.txt` changed | `fail` | `fail` |

Schema 1 authorises a path, not bytes, so A and B are indistinguishable to it, and
the verifier now says so in the status. Schema 2 binds the bytes: B fails on its
digest, and an attacker cannot repair that by editing the manifest, because the
manifest is inside the recorded tree and any edit changes the tree.

## What schema 2 does not settle

Schema 2 checks that the generated file is the one the maintainer declared when
they tagged the release. It does not establish that the declared file was itself
generated honestly. That depends on who produced the digest: a reproducible
generation step, an attestation, or a maintainer recording a file they trust.

Schema 2 declares single files only. A project that publishes many generated
files declares each one; `gpa extras add <file>...` computes and records the
digests. The two published tarballs in `tarball-sweep.md` would need 43 entries
(curl) and 237 entries (libarchive), where schema 1 covered them with a few
globs.
