export GN=<bench>
export W=$GN/work
# The published release: a copy of git-provenance-anchor@2.1.1 from npm, with its node_modules
# linked in; its hooks are made executable by running `gpa hooks path` once.
export GPA_PACKAGE=<bench>/gpa-repo
export HOOKS_DIR=<bench>/gpa-repo/hooks
export BENCH_LOCAL_RPC_URL=http://127.0.0.1:8545
export OWNER_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
export CI_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
export CI_ADDR=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
export GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_DATE="2026-12-04T00:00:00Z" GIT_COMMITTER_DATE="2026-12-04T00:00:00Z"
printf '[user]\n\tname = x\n\temail = x@example.test\n[init]\n\tdefaultBranch = main\n[advice]\n\tdetachedHead = false\n' > $GN/gitconfig-plain
cp $GN/gitconfig-plain $GN/gitconfig-consumer
printf '[core]\n\thooksPath = %s\n[gpa]\n\tnetwork = benchLocal\n' "${HOOKS_DIR:-$GN/hooks}" >> $GN/gitconfig-consumer
export GIT_CONFIG_GLOBAL=$GN/gitconfig-plain
gpa() { node $GPA_PACKAGE/cli/bin/gpa.js "$@"; }
asuser() { GIT_CONFIG_GLOBAL=$GN/gitconfig-consumer "$@"; }   # a user with the hook installed
run() { echo "\$ $*"; "$@" 2>&1; local rc=$?; echo "[exit $rc]"; return 0; }
rpc() { curl -s -X POST -H 'content-type: application/json' --data "{\"jsonrpc\":\"2.0\",\"method\":\"$1\",\"params\":[$2],\"id\":1}" $BENCH_LOCAL_RPC_URL; }
export BENCH_LOCAL2_RPC_URL=http://127.0.0.1:8545
export GPA_HOOK_CACHE=off
