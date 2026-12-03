#!/usr/bin/env bash
# Release-record scenarios for git-provenance-anchor 2.0.0.
# Usage: bash scenarios_release.sh S9   (each run starts from the 00_setup.sh baseline)
source <bench>/lib.sh
PID=0xa0be898870e427c46dfc948bbdfd1e6e4634c818bf02bb5953bdaa2275e20f39   # keccak256("bench-project")
source /dev/stdin <<'FN'
attacker_clone() {
  git clone -q file://$W/forge/proj.git $W/attacker
  ident $W/attacker attacker
  git -C $W/attacker config commit.gpgsign false
}
malicious_commit() {
  ( cd $W/attacker
    git checkout -q --orphan evil
    echo "MALICIOUS payload" > app.txt
    git add -A && git commit -q -m "chore(deps): lock file maintenance"
    git rev-parse HEAD )
}
ci_record() {  # what the recording job does after a tag push: fresh checkout of the forge, then gpa anchor
  rm -rf $W/ci && git clone -q file://$W/forge/proj.git $W/ci
  ( cd $W/ci && ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag "$1" --network benchLocal ${2:-} )
}
consumer_gpa() {
  rm -rf $W/consumer-gpa && git clone -q file://$W/forge/proj.git $W/consumer-gpa
  ( cd $W/consumer-gpa
    echo "v2.0.0 -> content: $(git show refs/tags/v2.0.0:app.txt 2>/dev/null || echo n/a)"
    run gpa reverify --network benchLocal --repo . "$@"
    run gpa verify --ref v2.0.0 --tag v2.0.0 --network benchLocal "$@"
    run gpa anchors --network benchLocal --all )
}
FN

S9() {
  echo "### S9 tag moved with a stolen push token; the tag push triggers the recording job, which holds the key"
  reset_world; attacker_clone
  M=$(malicious_commit); echo "malicious commit M=$M"
  ( cd $W/attacker && run git tag -f v2.0.0 $M && run git push -q --force origin refs/tags/v2.0.0 )
  echo "--- recording job runs on the moved tag ---"
  ci_record v2.0.0
  echo "--- fresh consumer ---"
  consumer_gpa
}

S9b() {
  echo "### S9b as S9, but the record is forced (stolen key used directly, or an edited workflow passing --allow-rerecord)"
  reset_world; attacker_clone
  M=$(malicious_commit); echo "malicious commit M=$M"
  ( cd $W/attacker && run git tag -f v2.0.0 $M && run git push -q --force origin refs/tags/v2.0.0 )
  echo "--- record written again with the moved tree ---"
  ci_record v2.0.0 --allow-rerecord
  echo "--- fresh consumer ---"
  consumer_gpa
  echo "--- the genuine release, from an earlier copy, against the same chain ---"
  ( cd $W/maint && run gpa verify --ref v2.0.0 --tag v2.0.0 --network benchLocal )
}

S10() {
  echo "### S10 legitimate moving tag: maintainer keeps a major tag v2 that follows v2.x.y"
  reset_world
  ( cd $W/maint
    git tag v2 v2.0.0 && git push -q origin v2
    echo "app version 2.0.1" > app.txt && git commit -q -S -am "release 2.0.1" && git tag v2.0.1
    git tag -f v2 v2.0.1 >/dev/null && git push -q origin main v2.0.1 && git push -q --force origin v2 )
  echo "--- v2 was recorded first at v2.0.0, then re-recorded deliberately at v2.0.1 ---"
  rm -rf $W/ci && git clone -q file://$W/forge/proj.git $W/ci
  ( cd $W/ci && git tag -f v2 v2.0.0 >/dev/null && ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag v2 --tree-hash $(git rev-parse v2.0.0^{tree}) --network benchLocal )
  ci_record v2.0.1
  ci_record v2 --allow-rerecord
  rm -rf $W/consumer-gpa && git clone -q file://$W/forge/proj.git $W/consumer-gpa
  ( cd $W/consumer-gpa
    echo "--- verifier that did not say v2 may move ---"
    run gpa verify --ref v2 --tag v2 --network benchLocal
    echo "--- verifier that accepts v2 as movable ---"
    run gpa verify --ref v2 --tag v2 --network benchLocal --allow-moved v2
    run gpa reverify --network benchLocal --repo . --allow-moved v2 )
}

S11() {
  echo "### S11 recording job re-runs on an unchanged release tag (idempotent, no second record)"
  reset_world
  ci_record v2.0.0
  ( cd $W/ci && run gpa anchors --network benchLocal --all )
}

S5b() {
  echo "### S5b key holder misuse, deliberate: the AUTHORISED key re-records the moved tag, overriding the refusal"
  reset_world
  ( cd $W/maint
    git fetch -q origin
    git checkout -q --orphan insider; echo "MALICIOUS payload" > app.txt; git add -A; git commit -q -S -m "release 2 hotfix"
    M=$(git rev-parse HEAD); echo "insider commit M=$M"
    run git tag -f v2.0.0 $M
    run gittuf rsl record refs/tags/v2.0.0 --local-only
    run git push -q --force origin refs/tags/v2.0.0
    run git push -q --force origin 'refs/gittuf/*'
    ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag v2.0.0 --network benchLocal --allow-rerecord
    git checkout -q main )
  run gittuf clone file://$W/forge/proj.git $W/consumer-gittuf
  ( cd $W/consumer-gittuf && run gittuf verify-ref refs/tags/v2.0.0 )
  consumer_gpa
}

S5c() {
  echo "### S5c key holder misuse, new release: the AUTHORISED keys publish and record a new malicious release v3.0.0"
  reset_world
  ( cd $W/maint
    echo "MALICIOUS release 3" > app.txt; git commit -q -S -am "release 3"
    run gittuf rsl record refs/heads/main --local-only
    git tag v3.0.0
    run gittuf rsl record refs/tags/v3.0.0 --local-only
    run git push -q origin main v3.0.0
    run git push -q --force origin 'refs/gittuf/*'
    ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag v3.0.0 --network benchLocal )
  run gittuf clone file://$W/forge/proj.git $W/consumer-gittuf
  ( cd $W/consumer-gittuf && run gittuf verify-ref refs/tags/v3.0.0 )
  rm -rf $W/consumer-gpa && git clone -q file://$W/forge/proj.git $W/consumer-gpa
  ( cd $W/consumer-gpa && run gpa verify --ref v3.0.0 --tag v3.0.0 --network benchLocal && run gpa reverify --network benchLocal --repo . )
}

S12() {
  echo "### S12 same tree recorded twice with different SBOMs (two CI platforms under 1.x, as for v1.0.1)"
  reset_world
  T=$(git -C $W/maint rev-parse v1.0.0^{tree})
  echo "--- a second record for v1.0.0, same tree, another SBOM hash, written straight to the contract ---"
  node -e '
    const { ethers } = require(process.argv[1] + "/node_modules/ethers");
    const abi = require(process.argv[1] + "/artifacts/contracts/AnchorRegistry.sol/AnchorRegistry.json").abi;
    (async () => {
      const p = new ethers.JsonRpcProvider(process.env.BENCH_LOCAL_RPC_URL);
      const w = new ethers.Wallet(process.env.CI_KEY, p);
      const c = new ethers.Contract(process.argv[2], abi, w);
      const tree = "0x" + "0".repeat(24) + process.argv[4];
      const tx = await c.anchor(process.argv[3], 0, "v1.0.0", tree, ethers.id("second platform sbom"));
      await tx.wait(); console.log("written", tx.hash);
    })().catch((e) => { console.error(e); process.exit(1); });
  ' <bench>/gpa-repo $(python3 -c "import json;print(json.load(open('<bench>/gpa-repo/deployments/benchLocal.json'))['address'])") $PID $T
  rm -rf $W/consumer-gpa && git clone -q file://$W/forge/proj.git $W/consumer-gpa
  ( cd $W/consumer-gpa
    run gpa verify --ref v1.0.0 --tag v1.0.0 --network benchLocal
    run gpa reverify --network benchLocal --repo .
    run gpa anchors --network benchLocal --all )
}

"$@"
