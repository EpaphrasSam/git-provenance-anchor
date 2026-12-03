#!/usr/bin/env bash
# Baseline: one project, two releases, protected by BOTH gittuf and gpa, pushed to a bare "forge".
source <bench>/lib.sh
rm -rf $W && mkdir -p $W/keys $W/forge
echo "== fresh local chain + AnchorRegistry deploy =="
curl -s -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","method":"hardhat_reset","params":[],"id":1}' $BENCH_LOCAL_RPC_URL; echo
node $BENCH/deploy-local.js
cd $W/keys
for k in root policy maint attacker; do ssh-keygen -q -t ecdsa -N "" -f $k; done

git init -q --bare $W/forge/proj.git
git init -q -b main $W/maint
cd $W/maint
ident . maintainer
git config gpg.format ssh
git config user.signingkey $W/keys/maint

echo "== gittuf adoption (maintainer side) =="
run gittuf trust init -k ../keys/root
run gittuf trust add-policy-key -k ../keys/root --policy-key ../keys/policy.pub
run gittuf policy init -k ../keys/policy --policy-name targets
run gittuf policy add-person -k ../keys/policy --person-ID maintainer --public-key ../keys/maint.pub
run gittuf policy add-rule -k ../keys/policy --rule-name protect-main --rule-pattern git:refs/heads/main --authorize maintainer
run gittuf policy add-rule -k ../keys/policy --rule-name protect-tags --rule-pattern "git:refs/tags/*" --authorize maintainer
run gittuf policy stage --local-only
run gittuf policy apply --local-only

echo "== gpa adoption (maintainer side): manifest committed with the code =="
run gpa init --label bench-project

echo "== release 1 =="
echo "app version 1" > app.txt
git add -A && git commit -q -S -m "release 1"
run gittuf rsl record refs/heads/main --local-only
git tag v1.0.0
run gittuf rsl record refs/tags/v1.0.0 --local-only

echo "== release 2 =="
echo "app version 2" > app.txt
git commit -q -S -am "release 2"
run gittuf rsl record refs/heads/main --local-only
git tag v2.0.0
run gittuf rsl record refs/tags/v2.0.0 --local-only

git remote add origin $W/forge/proj.git
run git push -q origin main --tags
run git push -q origin 'refs/gittuf/*'

echo "== gpa: register, allowlist the CI key, anchor both tags (as CI) =="
ANCHOR_DEPLOYER_KEY=$OWNER_KEY run gpa register --network benchLocal
ANCHOR_DEPLOYER_KEY=$OWNER_KEY run gpa allowlist add $CI_ADDR --network benchLocal
ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag v1.0.0 --network benchLocal
ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag v2.0.0 --network benchLocal

echo "== baseline checks in maintainer repo =="
run gittuf verify-ref refs/tags/v1.0.0
run gittuf verify-ref refs/tags/v2.0.0
run gittuf verify-ref refs/heads/main
run gpa reverify --network benchLocal
run gpa anchors --network benchLocal
echo "tree v1=$(git rev-parse v1.0.0^{tree}) v2=$(git rev-parse v2.0.0^{tree})"
echo "commit v1=$(git rev-parse v1.0.0) v2=$(git rev-parse v2.0.0)"

rm -rf $W/forge-baseline && cp -r $W/forge/proj.git $W/forge-baseline
rm -rf $W/maint-baseline && cp -r $W/maint $W/maint-baseline

echo "== chain snapshot for per-scenario reset =="
curl -s -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","method":"evm_snapshot","params":[],"id":1}' $BENCH_LOCAL_RPC_URL | python3 -c 'import sys,json;print(json.load(sys.stdin)["result"])' > $W/chain-snapshot.txt
cat $W/chain-snapshot.txt
echo "== RSL entries (newest first) =="
git -C $W/maint log --format='%h %s' refs/gittuf/reference-state-log | head -20
