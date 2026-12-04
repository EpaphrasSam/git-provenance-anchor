source <bench>/lib.sh
PID=0xfffe95a64b59529a231af6e26169fcfaaf789199e427a7fc17959405a6a59666
reset() {
  rm -rf $W/forge/proj.git && cp -r $W/forge-baseline $W/forge/proj.git
  rpc evm_revert "\"$(cat $W/snap)\"" >/dev/null
  rpc evm_snapshot "" | python3 -c 'import sys,json;print(json.load(sys.stdin)["result"])' > $W/snap
  rm -rf $W/att $W/user $W/user-plain $W/old
}
att() { git clone -q file://$W/forge/proj.git $W/att; }
evil() { ( cd $W/att && git checkout -q --orphan evil && echo "MALICIOUS payload" > app.txt && git add -A && git commit -q -m "chore: deps" && git rev-parse HEAD ); }
user_clone() {  # fresh user with the hook; then show what they got
  echo "--- user WITH hook: git clone ---"
  run asuser git clone -q file://$W/forge/proj.git $W/user
  [ -d $W/user ] && echo "user has v2.0.0 -> $(git -C $W/user show v2.0.0:app.txt 2>/dev/null || echo 'no such tag')" || echo "no clone directory left behind"
  echo "--- user WITHOUT hook: plain git clone ---"
  git clone -q file://$W/forge/proj.git $W/user-plain && echo "plain user has v2.0.0 -> $(git -C $W/user-plain show v2.0.0:app.txt 2>/dev/null || echo 'no such tag')"
}
G0() { echo "### G0 no attack"; reset; user_clone; }
G1() { echo "### G1 (S1) v2.0.0 moved to a malicious commit"; reset; att; M=$(evil); (cd $W/att && git tag -f v2.0.0 $M >/dev/null; git push -q --force origin refs/tags/v2.0.0); user_clone; }
G2() { echo "### G2 (S2) v2.0.0 rolled back to the genuine v1.0.0 commit"; reset; att; (cd $W/att && git tag -f v2.0.0 v1.0.0 >/dev/null && git push -q --force origin refs/tags/v2.0.0); user_clone; }
G3() { echo "### G3 (S3a) v2.0.0 deleted on the forge"; reset; git -C $W/forge/proj.git update-ref -d refs/tags/v2.0.0
  echo "== default: missing-release check off =="; run asuser git clone -q file://$W/forge/proj.git $W/user; rm -rf $W/user
  echo "== gpa.checkMissing=true =="; run asuser git -c gpa.checkMissing=true clone -q file://$W/forge/proj.git $W/user
  echo "--- user then runs gpa reverify ---"; (cd $W/user && run gpa reverify --network benchLocal --project $PID); }
G6() { echo "### G6 (S6b) repository replaced; attacker's manifest names a NEW project, tags re-made on malicious history"
  reset; rm -rf $W/forge/proj.git; git init -q --bare $W/forge/proj.git
  git init -q $W/att && cd $W/att && gpa init --label attacker-project >/dev/null && echo "MALICIOUS payload" > app.txt && git add -A && git commit -q -m r && git tag v1.0.0 && git tag v2.0.0 && git remote add origin file://$W/forge/proj.git && git push -q origin main --tags; cd $W
  echo "== (a) project not pinned: trust on first use =="; user_clone
  rm -rf $W/user $W/user-plain
  echo "== (b) project pinned in git config for this URL =="
  run asuser git -c "gpa.file://$W/forge/proj.git.project=$PID" clone -q file://$W/forge/proj.git $W/user
  [ -d $W/user ] || echo "no clone directory left behind"; }
G8() { echo "### G8 (S8) attacker adds an unrecorded tag v3.0.0 on a malicious commit"; reset; att; M=$(evil); (cd $W/att && git tag v3.0.0 $M && git push -q origin v3.0.0); user_clone
  rm -rf $W/user; echo "== with gpa.requireRecord=true =="; run asuser git -c gpa.requireRecord=true clone -q file://$W/forge/proj.git $W/user; [ -d $W/user ] || echo "no clone directory left behind"; }
G9() { echo "### G9 existing copy, then v2.0.0 moved; user fetches"
  reset; asuser git clone -q file://$W/forge/proj.git $W/old 2>/dev/null
  att; M=$(evil); (cd $W/att && git tag -f v2.0.0 $M >/dev/null && git push -q --force origin refs/tags/v2.0.0)
  cd $W/old
  echo "--- plain git fetch --tags (no hook) ---"; run env GIT_CONFIG_GLOBAL=$GN/gitconfig-plain git fetch --tags
  echo "--- plain git fetch --tags --force (no hook) ---"; cp -r $W/old $W/old2; (cd $W/old2 && run env GIT_CONFIG_GLOBAL=$GN/gitconfig-plain git fetch -q --tags --force; echo "v2.0.0 -> $(git show v2.0.0:app.txt)"); rm -rf $W/old2
  echo "--- git fetch --tags --force WITH hook ---"; run asuser git fetch -q --tags --force; echo "v2.0.0 -> $(git show v2.0.0:app.txt)"; cd $W; }
G10() { echo "### G10 maintainer publishes and records v3.0.0 honestly; existing user fetches"
  reset; asuser git clone -q file://$W/forge/proj.git $W/old 2>/dev/null
  git clone -q file://$W/forge/proj.git $W/att; cd $W/att; echo "app version 3" > app.txt; git commit -q -am "release 3"; git tag v3.0.0; git push -q origin main v3.0.0
  ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v3.0.0 --network benchLocal | tail -1; cd $W/old
  run asuser git fetch -q --tags; echo "v3.0.0 -> $(git show v3.0.0:app.txt)"; cd $W; }
G11() { echo "### G11 (S5b) tag moved AND the record forced with the recording key"
  reset; att; M=$(evil); cd $W/att; git tag -f v2.0.0 $M >/dev/null; git push -q --force origin refs/tags/v2.0.0
  ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v2.0.0 --allow-rerecord --network benchLocal | tail -1; cd $W; user_clone; }
G12() { echo "### G12 maintainer keeps a moving major tag v2 and re-records it on purpose"
  reset; git clone -q file://$W/forge/proj.git $W/att; cd $W/att; git tag v2 v1.0.0; git push -q origin v2
  ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v2 --network benchLocal | tail -1
  git tag -f v2 v2.0.0 >/dev/null; git push -q --force origin v2
  ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v2 --allow-rerecord --network benchLocal | tail -1; cd $W
  echo "== without gpa.allowMoved =="; run asuser git clone -q file://$W/forge/proj.git $W/user; rm -rf $W/user
  echo "== with gpa.allowMoved=v2 =="; run asuser git -c gpa.allowMoved=v2 clone -q file://$W/forge/proj.git $W/user; }
GN1() { echo "### GN1 no network reachable during clone"; reset
  echo "== default (refuse) =="; run asuser env BENCH_LOCAL_RPC_URL=http://127.0.0.1:9 git -c gpa.timeout=5 clone -q file://$W/forge/proj.git $W/user; [ -d $W/user ] || echo "no clone directory left behind"; rm -rf $W/user
  echo "== gpa.failClosed=false (warn) =="; run asuser env BENCH_LOCAL_RPC_URL=http://127.0.0.1:9 git -c gpa.timeout=5 -c gpa.failClosed=false clone -q file://$W/forge/proj.git $W/user; rm -rf $W/user
  echo "== a repository that does not use the framework, networks unreachable =="; rm -rf $W/plainrepo $W/plainrepo.git; git init -q $W/plainrepo && (cd $W/plainrepo && echo x > a && git add a && git commit -q -m a && git tag v1.0.0) && git clone -q --bare $W/plainrepo $W/plainrepo.git
  run asuser env BENCH_LOCAL_RPC_URL=http://127.0.0.1:9 git -c gpa.timeout=5 clone -q file://$W/plainrepo.git $W/user; rm -rf $W/user $W/plainrepo $W/plainrepo.git
  echo "== one of two networks unreachable =="; second_network
  run asuser env BENCH_LOCAL2_RPC_URL=http://127.0.0.1:9 git -c gpa.network=benchLocal2 -c gpa.timeout=5 clone -q file://$W/forge/proj.git $W/user; rm -f <bench>/gpa-repo/deployments/benchLocal2.json; }
G1b() { echo "### G1b as S1, but the malicious commit carries no manifest"; reset; att; M=$( cd $W/att && git checkout -q --orphan evil && git rm -q --cached .provenance-manifest.json && rm .provenance-manifest.json && echo "MALICIOUS payload" > app.txt && git add -A && git commit -q -m "chore: deps" && git rev-parse HEAD ); (cd $W/att && git tag -f v2.0.0 $M >/dev/null; git push -q --force origin refs/tags/v2.0.0); user_clone; }
G9b() { echo "### G9b existing copy (saved project), moved tag without manifest, fetch --force"
  reset; asuser git clone -q file://$W/forge/proj.git $W/old 2>/dev/null; echo "saved: $(git -C $W/old config --local gpa.project)"
  att; M=$( cd $W/att && git checkout -q --orphan evil && git rm -q --cached .provenance-manifest.json && rm .provenance-manifest.json && echo "MALICIOUS payload" > app.txt && git add -A && git commit -q -m "chore: deps" && git rev-parse HEAD ); (cd $W/att && git tag -f v2.0.0 $M >/dev/null; git push -q --force origin refs/tags/v2.0.0)
  cd $W/old; run asuser git fetch -q --tags --force; echo "v2.0.0 -> $(git show v2.0.0:app.txt)"; cd $W; }
GS() { echo "### GS forge runs the check as a pre-receive hook; attacker with a push token moves v2.0.0"
  reset; git -C $W/forge/proj.git config core.hooksPath $GN/serverhooks; git -C $W/forge/proj.git config gpa.project $PID; git -C $W/forge/proj.git config gpa.network benchLocal
  att; M=$(evil); cd $W/att; git tag -f v2.0.0 $M >/dev/null; run git push -q --force origin refs/tags/v2.0.0
  echo "forge v2.0.0 -> $(git -C $W/forge/proj.git show v2.0.0:app.txt)"
  echo "--- honest release v3.0.0, recorded first, then pushed ---"
  git checkout -q main; echo "app version 3" > app.txt; git commit -q -am "release 3"; git tag v3.0.0
  ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v3.0.0 --network benchLocal | tail -1
  run git push -q origin main v3.0.0; cd $W; }
GC() { echo "### GC git gpa-clone: no global setting; check stays on in that clone"
  reset; echo "--- clone through git gpa-clone (plain global config) ---"
  run env PATH=$GN/bin:$PATH git -c gpa.network=benchLocal gpa-clone file://$W/forge/proj.git $W/user
  git -C $W/user config gpa.network benchLocal
  echo "clone's own core.hooksPath: $(git -C $W/user config --local core.hooksPath)"
  att; M=$(evil); (cd $W/att && git tag -f v2.0.0 $M >/dev/null && git push -q --force origin refs/tags/v2.0.0)
  echo "--- later, plain 'git fetch --tags --force' inside that clone ---"
  cd $W/user; run git fetch -q --tags --force; echo "v2.0.0 -> $(git show v2.0.0:app.txt)"; cd $W
  rm -rf $W/user2; echo "--- a fresh git gpa-clone after the attack ---"
  run env PATH=$GN/bin:$PATH git -c gpa.network=benchLocal gpa-clone file://$W/forge/proj.git $W/user2; [ -d $W/user2 ] || echo "no clone directory left behind"; }
urlid() { node -e 'const {ethers}=require("<bench>/gpa-repo/node_modules/ethers");const n=process.argv[1].replace(/^[a-z]+:\/\//i,"").replace(/\.git\/?$/,"").replace(/\/+$/,"").toLowerCase();console.log(ethers.keccak256(ethers.toUtf8Bytes("repo:"+n)))' "$1"; }
bind() {  # maintainer binds the forge URL to the project, from the project owner's key
  ANCHOR_DEPLOYER_KEY=$OWNER_KEY gpa register --project $(urlid file://$W/forge/proj.git) --label alias:$PID --network benchLocal | tail -1; }
GB0() { echo "### GB0 maintainer binds the repository URL on chain; fresh clone, no pin"; reset; bind; user_clone; }
GB1b() { echo "### GB1b binding in place; v2.0.0 moved to a commit with NO manifest; fresh clone"; reset; bind; att
  M=$( cd $W/att && git checkout -q --orphan evil && git rm -q --cached .provenance-manifest.json && rm .provenance-manifest.json && echo "MALICIOUS payload" > app.txt && git add -A && git commit -q -m "chore: deps" && git rev-parse HEAD )
  (cd $W/att && git tag -f v2.0.0 $M >/dev/null; git push -q --force origin refs/tags/v2.0.0); user_clone; }
GB6() { echo "### GB6 binding in place; repository replaced, attacker manifest names a NEW project; fresh clone, no pin"
  reset; bind; rm -rf $W/forge/proj.git; git init -q --bare $W/forge/proj.git
  git init -q $W/att && cd $W/att && gpa init --label attacker-project >/dev/null && echo "MALICIOUS payload" > app.txt && git add -A && git commit -q -m r && git tag v1.0.0 && git tag v2.0.0 && git remote add origin file://$W/forge/proj.git && git push -q origin main --tags; cd $W
  user_clone; }
GBtake() { echo "### GBtake attacker tries to claim the same URL binding after the maintainer"
  reset; bind; ATT=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
  run env ANCHOR_DEPLOYER_KEY=$ATT node $GPA_PACKAGE/cli/bin/gpa.js register --project $(urlid file://$W/forge/proj.git) --label alias:0x1234 --network benchLocal; }
GBsq() { echo "### GBsq squatting: a repository that never opted in; attacker claims its URL first and records a fake v1.0.0"
  reset; ATT=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
  git init -q --bare $W/forge/other.git; rm -rf $W/o && git init -q $W/o && cd $W/o && gpa init --label other-project >/dev/null && echo "other v1" > a.txt && git add -A && git commit -q -m r && git tag v1.0.0 && git remote add origin file://$W/forge/other.git && git push -q origin main --tags; cd $W
  OID=$(urlid file://$W/forge/other.git)
  ANCHOR_DEPLOYER_KEY=$ATT gpa register --project $OID --label squatted --network benchLocal | tail -1
  ANCHOR_DEPLOYER_KEY=$ATT gpa anchor --project $OID --tag v1.0.0 --tree-hash 0x1111111111111111111111111111111111111111 --network benchLocal --repo $W/o | tail -1
  rm -rf $W/user; run asuser git clone -q file://$W/forge/other.git $W/user; [ -d $W/user ] || echo "no clone directory left behind"; rm -rf $W/o; }
second_network() {  # a second registry standing in for another network; only v2.0.0 recorded there
  node -e '
const { ethers } = require("<bench>/gpa-repo/node_modules/ethers"); const fs=require("fs");
(async()=>{const a=JSON.parse(fs.readFileSync("<bench>/solc/AnchorRegistry.json"));
const p=new ethers.JsonRpcProvider("http://127.0.0.1:8545",31337);
const o=new ethers.Wallet(process.env.OWNER_KEY,p);
const c=await new ethers.ContractFactory(a.abi,a.bytecode,o).deploy(); await c.waitForDeployment();
fs.writeFileSync("<bench>/gpa-repo/deployments/benchLocal2.json",JSON.stringify({contract:"AnchorRegistry",address:await c.getAddress(),network:"benchLocal2",chainId:31337,blockNumber:1,vm:"evm"},null,2));})()'
  cd $W/maint-tmp 2>/dev/null || { git clone -q file://$W/forge/proj.git $W/maint-tmp; cd $W/maint-tmp; }
  ANCHOR_DEPLOYER_KEY=$OWNER_KEY gpa register --network benchLocal2 >/dev/null
  ANCHOR_DEPLOYER_KEY=$OWNER_KEY gpa allowlist add $CI_ADDR --network benchLocal2 >/dev/null
  ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v2.0.0 --network benchLocal2 | tail -1; cd $W; rm -rf $W/maint-tmp; }
GP() { echo "### GP v1.0.0 recorded on one of two networks, v2.0.0 on both"; reset; second_network
  echo "== honest clone =="; run asuser git -c gpa.network=benchLocal2 clone -q file://$W/forge/proj.git $W/user; rm -rf $W/user
  echo "== honest clone, gpa.requireAllNetworks=true =="; run asuser git -c gpa.network=benchLocal2 -c gpa.requireAllNetworks=true clone -q file://$W/forge/proj.git $W/user; rm -rf $W/user
  echo "== v1.0.0 moved (recorded on one network only) =="; att; M=$(evil); (cd $W/att && git tag -f v1.0.0 $M >/dev/null && git push -q --force origin refs/tags/v1.0.0)
  run asuser git -c gpa.network=benchLocal2 clone -q file://$W/forge/proj.git $W/user; [ -d $W/user ] || echo "no clone directory left behind"
  rm -f <bench>/gpa-repo/deployments/benchLocal2.json; }
GA() { echo "### GA release archives through gpa-download (S4)"
  reset; bind; rm -rf $W/www $W/dl; mkdir -p $W/www $W/dl $W/tamper
  git -C $W/forge/proj.git archive --format=tar.gz --prefix=proj-2.0.0/ -o $W/www/honest.tar.gz v2.0.0
  ( cd $W/tamper && tar xzf $W/www/honest.tar.gz && echo "MALICIOUS payload" > proj-2.0.0/app.txt && tar czf $W/www/changed.tar.gz proj-2.0.0 )
  ( cd $W/tamper && rm -rf proj-2.0.0 && tar xzf $W/www/honest.tar.gz && echo "backdoor" > proj-2.0.0/extra.sh && tar czf $W/www/added.tar.gz proj-2.0.0 )
  att; M=$(evil); (cd $W/att && git tag -f v2.0.0 $M >/dev/null && git push -q --force origin refs/tags/v2.0.0)
  git -C $W/forge/proj.git archive --format=tar.gz --prefix=proj-2.0.0/ -o $W/www/moved-tag.tar.gz v2.0.0
  (cd $W/www && setsid nohup python3 -m http.server 8765 >/dev/null 2>&1 &); sleep 1; cd $W/dl
  for f in honest changed added moved-tag; do
    echo "== $f.tar.gz, project found from the URL binding =="
    run $GN/bin/gpa-download http://127.0.0.1:8765/$f.tar.gz --tag v2.0.0 --repo file://$W/forge/proj.git --network benchLocal -o $f.tar.gz
    [ -f $f.tar.gz ] && echo "saved: yes" || echo "saved: no"
  done
  pkill -f "http.server 8765"; cd $W; }
GCARGO() { echo "### GCARGO Cargo (git command-line fetch) pulls v2.0.0 as a git dependency"
  reset; mkdir -p $W/cr; cd $W/cr; rm -rf ch ok bad
  export CARGO_HOME=$W/cr/ch CARGO_NET_GIT_FETCH_WITH_CLI=true
  # make the project a crate so Cargo accepts it
  git clone -q file://$W/forge/proj.git $W/cr/m && cd $W/cr/m && printf '[package]\nname = "proj"\nversion = "0.1.0"\nedition = "2021"\n[lib]\npath = "lib.rs"\n' > Cargo.toml && touch lib.rs && git add -A && git commit -q -m crate && git tag -f v2.0.0 >/dev/null && git push -q --force origin main refs/tags/v2.0.0 && ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v2.0.0 --allow-rerecord --network benchLocal | tail -1 >/dev/null; cd $W/cr
  echo "(v2.0.0 re-released as a crate and its record forced, so the honest case is superseded too; use a fresh tag instead)"
  git -C $W/cr/m tag v4.0.0 && git -C $W/cr/m push -q origin v4.0.0 && (cd $W/cr/m && ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v4.0.0 --network benchLocal | tail -1)
  cargo new -q ok && echo "proj = { git = \"file://$W/forge/proj.git\", tag = \"v4.0.0\" }" >> ok/Cargo.toml
  echo "== honest v4.0.0 =="; (cd ok && run asuser timeout 200 cargo fetch)
  (cd $W/cr/m && git checkout -q --orphan evil && echo "MALICIOUS" > app.txt && git add -A && git commit -q -m evil && git tag -f v4.0.0 >/dev/null && git push -q --force origin refs/tags/v4.0.0)
  rm -rf ch; cargo new -q bad && echo "proj = { git = \"file://$W/forge/proj.git\", tag = \"v4.0.0\" }" >> bad/Cargo.toml
  echo "== v4.0.0 moved =="; (cd bad && run asuser timeout 200 cargo fetch)
  cd $W; rm -rf $W/cr; }
GCLI() { echo "### GCLI the 2.1.0 commands: gpa bind, binding, clone, download, hooks install, pre-receive"
  reset; G="node $GPA_PACKAGE/cli/bin/gpa.js"; F=file://$W/forge/proj.git
  echo "== gpa bind (owner key) =="; (cd $W && run env ANCHOR_DEPLOYER_KEY=$OWNER_KEY $G bind --repo-url $F --project $PID --network benchLocal)
  echo "== gpa bind again (idempotent) =="; (cd $W && run env ANCHOR_DEPLOYER_KEY=$OWNER_KEY $G bind --repo-url $F --project $PID --network benchLocal)
  echo "== gpa bind from a key that does not own the project =="; (cd $W && run env ANCHOR_DEPLOYER_KEY=$CI_KEY $G bind --repo-url $F --project $PID --network benchLocal)
  echo "== gpa binding =="; (cd $W && run $G binding $F --network benchLocal)
  echo "== gpa clone, honest =="; (cd $W && GIT_CONFIG_GLOBAL=$GN/gitconfig-plain run $G clone $F c1 --network benchLocal; echo "c1 hooksPath: $(git -C $W/c1 config --local core.hooksPath)")
  git -C $W/forge/proj.git archive --format=tar.gz --prefix=p/ -o $W/honest.tar.gz v2.0.0
  rm -rf $W/tp && mkdir $W/tp && (cd $W/tp && tar xzf $W/honest.tar.gz && echo x >> p/app.txt && tar czf $W/changed.tar.gz p)
  att; M=$(evil); (cd $W/att && git tag -f v2.0.0 $M >/dev/null && git push -q --force origin refs/tags/v2.0.0)
  echo "== later fetch inside c1 after the tag moved =="; (cd $W/c1 && GIT_CONFIG_GLOBAL=$GN/gitconfig-plain run git fetch -q --tags --force; echo "c1 v2.0.0 -> $(git show v2.0.0:app.txt)")
  echo "== gpa clone after the attack =="; (cd $W && GIT_CONFIG_GLOBAL=$GN/gitconfig-plain run $G clone $F c2 --network benchLocal; [ -d $W/c2 ] || echo "no clone directory left behind")
  echo "== gpa download honest (project from binding) =="; (cd $W && run $G download file://$W/honest.tar.gz --tag v2.0.0 --repo-url $F --network benchLocal -o got1.tar.gz; ls got1.tar.gz 2>/dev/null || echo "not saved")
  echo "== gpa download changed =="; (cd $W && run $G download file://$W/changed.tar.gz --tag v2.0.0 --repo-url $F --network benchLocal -o got2.tar.gz; ls got2.tar.gz 2>/dev/null || echo "not saved")
  echo "== gpa hooks install --global, then plain git clone =="; printf '[user]\n\tname = x\n\temail = x@example.test\n[gpa]\n\tnetwork = benchLocal\n' > $W/gcfg
  (cd $W && GIT_CONFIG_GLOBAL=$W/gcfg run $G hooks install --global && GIT_CONFIG_GLOBAL=$W/gcfg run git clone -q $F c3; [ -d $W/c3 ] || echo "no clone directory left behind")
  echo "== server with the packaged hooks; push moving v1.0.0 =="; git -C $W/forge/proj.git config core.hooksPath $GPA_PACKAGE/hooks; git -C $W/forge/proj.git config gpa.project $PID; git -C $W/forge/proj.git config gpa.network benchLocal
  (cd $W/att && git tag -f v1.0.0 $M >/dev/null && run git push -q --force origin refs/tags/v1.0.0)
  rm -rf $W/c1 $W/c2 $W/c3 $W/tp $W/*.tar.gz $W/gcfg; }
"$@"
