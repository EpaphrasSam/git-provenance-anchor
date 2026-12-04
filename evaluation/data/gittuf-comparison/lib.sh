#!/usr/bin/env bash
# Shared helpers for the gittuf vs gpa scenario bench.
export BENCH=<bench>
export W=$BENCH/work
export BENCH_LOCAL_RPC_URL=http://127.0.0.1:8545
export OWNER_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80   # hardhat #0, project owner
export CI_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d      # hardhat #1, CI anchoring key
export CI_ADDR=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
export GIT_CONFIG_GLOBAL=<bench>/gitconfig GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_DATE="2026-12-02T00:00:00Z" GIT_COMMITTER_DATE="2026-12-02T00:00:00Z"

# The published release: npm install git-provenance-anchor@2.1.1 in $BENCH/gpa211, with
# deployments/benchLocal.json (written by deploy-local.js) linked into the installed package.
gpa() { node $BENCH/gpa211/node_modules/git-provenance-anchor/cli/bin/gpa.js "$@"; }

# run: print the command, then its output and exit code, so logs show exactly what ran.
run() {
  echo "\$ $*"
  "$@" 2>&1
  local rc=$?
  echo "[exit $rc]"
  return 0
}

ident() {  # ident <dir> <name>
  git -C "$1" config user.name "$2"
  git -C "$1" config user.email "$2@example.test"
}

reset_world() {  # restore forge + chain to the baseline produced by 00_setup.sh
  rm -rf $W/forge/proj.git && cp -r $W/forge-baseline $W/forge/proj.git
  local id; id=$(cat $W/chain-snapshot.txt)
  curl -s -X POST -H 'content-type: application/json' --data "{\"jsonrpc\":\"2.0\",\"method\":\"evm_revert\",\"params\":[\"$id\"],\"id\":1}" $BENCH_LOCAL_RPC_URL >/dev/null
  curl -s -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","method":"evm_snapshot","params":[],"id":1}' $BENCH_LOCAL_RPC_URL | python3 -c 'import sys,json;print(json.load(sys.stdin)["result"])' > $W/chain-snapshot.txt
  rm -rf $W/maint && cp -r $W/maint-baseline $W/maint
  rm -rf $W/attacker $W/consumer-gittuf $W/consumer-gpa $W/s
  mkdir -p $W/s
}

consumer_checks() {  # fresh consumers arrive after the attack and verify v1.0.0 and v2.0.0
  local pid=${1:-}
  echo "--- consumer using gittuf (fresh gittuf clone) ---"
  run gittuf clone file://$W/forge/proj.git $W/consumer-gittuf
  ( cd $W/consumer-gittuf
    echo "v2.0.0 -> commit $(git rev-parse -q --verify refs/tags/v2.0.0 || echo MISSING)  content: $(git show refs/tags/v2.0.0:app.txt 2>/dev/null || echo n/a)"
    run gittuf verify-ref refs/tags/v1.0.0
    run gittuf verify-ref refs/tags/v2.0.0
    run gittuf verify-ref refs/heads/main )
  echo "--- consumer using gpa (plain git clone, then reverify against the chain) ---"
  run git clone -q file://$W/forge/proj.git $W/consumer-gpa
  ( cd $W/consumer-gpa
    echo "v2.0.0 -> commit $(git rev-parse -q --verify refs/tags/v2.0.0 || echo MISSING)  content: $(git show refs/tags/v2.0.0:app.txt 2>/dev/null || echo n/a)"
    if [ -n "$pid" ]; then run gpa reverify --network benchLocal --repo . --project $pid
    else run gpa reverify --network benchLocal --repo .; fi
    if [ -n "$pid" ]; then run gpa anchors --network benchLocal --project $pid
    else run gpa anchors --network benchLocal; fi )
}
