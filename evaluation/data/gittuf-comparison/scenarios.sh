#!/usr/bin/env bash
# Attack scenarios. Usage: bash scenarios.sh S1   (each run starts from the 00_setup.sh baseline)
source <bench>/lib.sh
PID=0xa0be898870e427c46dfc948bbdfd1e6e4634c818bf02bb5953bdaa2275e20f39   # keccak256("bench-project")

attacker_clone() {  # attacker has push access to the forge (stolen token) but none of the maintainer's keys
  git clone -q file://$W/forge/proj.git $W/attacker
  ident $W/attacker attacker
  git -C $W/attacker config commit.gpgsign false
}

malicious_commit() {  # orphan commit, like the tj-actions payload commit
  ( cd $W/attacker
    git checkout -q --orphan evil
    echo "MALICIOUS payload" > app.txt
    git add -A && git commit -q -m "chore(deps): lock file maintenance"
    git rev-parse HEAD )
}

S0() {
  echo "### S0 control: no attack"
  reset_world
  consumer_checks
}

S1() {
  echo "### S1 tag retarget with a stolen push token (tj-actions pattern); attacker does not touch gittuf metadata"
  reset_world; attacker_clone
  M=$(malicious_commit); echo "malicious commit M=$M"
  ( cd $W/attacker && run git tag -f v2.0.0 $M && run git push -q --force origin refs/tags/v2.0.0 )
  consumer_checks
}

S1b() {
  echo "### S1b same as S1, but the attacker also appends an RSL entry signed with their OWN key"
  reset_world
  run gittuf clone file://$W/forge/proj.git $W/attacker
  ident $W/attacker attacker
  ( cd $W/attacker
    git config gpg.format ssh; git config user.signingkey $W/keys/attacker; git config commit.gpgsign false
    git checkout -q --orphan evil; echo "MALICIOUS payload" > app.txt; git add -A; git commit -q -m "chore(deps): lock file maintenance"
    M=$(git rev-parse HEAD); echo "malicious commit M=$M"
    run git tag -f v2.0.0 $M
    run gittuf rsl record refs/tags/v2.0.0 --local-only
    run git push -q --force origin refs/tags/v2.0.0
    run git push -q --force origin 'refs/gittuf/*' )
  consumer_checks
}

S2() {
  echo "### S2 rollback: v2.0.0 repointed to the GENUINE, maintainer-signed v1.0.0 commit"
  reset_world; attacker_clone
  V1=$(git -C $W/attacker rev-parse refs/tags/v1.0.0^{commit})
  ( cd $W/attacker && run git tag -f v2.0.0 $V1 && run git push -q --force origin refs/tags/v2.0.0 )
  echo "--- does a plain signature check notice? ---"
  echo "maintainer@example.test $(cat $W/keys/maint.pub)" > $W/s/allowed_signers
  git clone -q file://$W/forge/proj.git $W/s/sigcheck
  ( cd $W/s/sigcheck && git config gpg.ssh.allowedSignersFile $W/s/allowed_signers && run git verify-commit refs/tags/v2.0.0 )
  consumer_checks
}

S3() {
  echo "### S3 freeze: the forge hides release 2 (tag deleted, main and RSL rewound to the release-1 state)"
  reset_world
  F=$W/forge/proj.git
  V1=$(git -C $F rev-parse refs/tags/v1.0.0)
  RSL_V1=$(git -C $F log --format='%H %B' refs/gittuf/reference-state-log | awk '/^[0-9a-f]{40} RSL/{h=$1} /ref: refs\/tags\/v1.0.0/{print h; exit}')
  echo "rewinding RSL to entry $RSL_V1 (the v1.0.0 record)"
  run git -C $F update-ref -d refs/tags/v2.0.0
  run git -C $F update-ref refs/heads/main $V1
  run git -C $F update-ref refs/gittuf/reference-state-log $RSL_V1
  consumer_checks
  echo "--- for comparison: gittuf asked about a tag that never existed ---"
  ( cd $W/consumer-gittuf && run gittuf verify-ref refs/tags/v9.9.9 )
}

S4() {
  echo "### S4 source archive substitution after release (gpa verify on archives; gittuf has no archive check)"
  reset_world
  cd $W/s
  git -C $W/maint archive --format=tar.gz --prefix=proj-2.0.0/ -o $W/s/release-clean.tar.gz v2.0.0
  mkdir t1 && tar -xzf release-clean.tar.gz -C t1 && echo "app version 2 + backdoor" > t1/proj-2.0.0/app.txt && tar -czf release-modified.tar.gz -C t1 proj-2.0.0
  mkdir t2 && tar -xzf release-clean.tar.gz -C t2 && mkdir -p t2/proj-2.0.0/m4 && echo "malicious macro" > t2/proj-2.0.0/m4/build-to-host.m4 && tar -czf release-extra.tar.gz -C t2 proj-2.0.0
  for a in release-clean release-modified release-extra; do
    run gpa verify $W/s/$a.tar.gz --tag v2.0.0 --network benchLocal --project $PID
  done
  echo "--- gittuf command surface (no artefact/archive verification command) ---"
  gittuf --help | sed -n '/Available Commands/,/^$/p'
}

S5() {
  echo "### S5 key holder misuse: the AUTHORISED key moves/records the tag (malicious maintainer or stolen signing key)"
  reset_world
  ( cd $W/maint
    git fetch -q origin
    git checkout -q --orphan insider; echo "MALICIOUS payload" > app.txt; git add -A; git commit -q -S -m "release 2 hotfix"
    M=$(git rev-parse HEAD); echo "insider commit M=$M"
    run git tag -f v2.0.0 $M
    echo "--- gittuf: maintainer key signs the RSL entry ---"
    run gittuf rsl record refs/tags/v2.0.0 --local-only
    run git push -q --force origin refs/tags/v2.0.0
    run git push -q --force origin 'refs/gittuf/*'
    echo "--- gpa: CI key re-anchors v2.0.0 to the new tree ---"
    ANCHOR_DEPLOYER_KEY=$CI_KEY run gpa anchor --tag v2.0.0 --network benchLocal
    git checkout -q main )
  consumer_checks
  echo "--- the trace each system keeps of the change ---"
  ( cd $W/consumer-gittuf && run gittuf rsl log )
}

S6() {
  echo "### S6 repository replaced (account takeover / delete-and-recreate): attacker rebuilds the repo with their OWN gittuf root"
  reset_world
  rm -rf $W/forge/proj.git && git init -q --bare $W/forge/proj.git
  mkdir -p $W/s/akeys && for k in root policy dev; do ssh-keygen -q -t ecdsa -N "" -f $W/s/akeys/$k; done
  git init -q -b main $W/attacker && cd $W/attacker && ident . attacker
  git config gpg.format ssh; git config user.signingkey $W/s/akeys/dev
  gittuf trust init -k $W/s/akeys/root
  gittuf trust add-policy-key -k $W/s/akeys/root --policy-key $W/s/akeys/policy.pub
  gittuf policy init -k $W/s/akeys/policy --policy-name targets
  gittuf policy add-person -k $W/s/akeys/policy --person-ID dev --public-key $W/s/akeys/dev.pub
  gittuf policy add-rule -k $W/s/akeys/policy --rule-name protect-main --rule-pattern git:refs/heads/main --authorize dev
  gittuf policy add-rule -k $W/s/akeys/policy --rule-name protect-tags --rule-pattern "git:refs/tags/*" --authorize dev
  gittuf policy stage --local-only; gittuf policy apply --local-only
  git show $(git -C $W/maint rev-parse v1.0.0):.provenance-manifest.json > .provenance-manifest.json 2>/dev/null || cp $W/maint/.provenance-manifest.json .
  echo "MALICIOUS payload" > app.txt; git add -A; git commit -q -S -m "release 1"
  gittuf rsl record refs/heads/main --local-only; git tag v1.0.0; gittuf rsl record refs/tags/v1.0.0 --local-only
  echo "MALICIOUS payload 2" > app.txt; git commit -q -S -am "release 2"
  gittuf rsl record refs/heads/main --local-only; git tag v2.0.0; gittuf rsl record refs/tags/v2.0.0 --local-only
  git remote add origin $W/forge/proj.git; git push -q origin main --tags; git push -q origin 'refs/gittuf/*'
  echo "--- the attacker cannot take over the on-chain project id (first registration wins) ---"
  ANCHOR_DEPLOYER_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a run gpa register --network benchLocal --project $PID --label bench-project
  consumer_checks
  echo "--- S6 variant: consumers who pinned trust out of band ---"
  echo "gittuf consumer comparing the repo's root key against the maintainer's known root public key:"
  echo "key IDs listed in the replaced repo's gittuf root metadata:"
  ( cd $W/consumer-gittuf && git show refs/gittuf/policy:metadata/root.json | python3 -c 'import sys,json,base64;d=json.load(sys.stdin);print("\n".join("  "+k for k in json.loads(base64.b64decode(d["payload"]))["principals"]))' )
  echo "maintainer's real root key: $(ssh-keygen -lf $W/keys/root.pub | awk '{print $2}')   attacker root key: $(ssh-keygen -lf $W/s/akeys/root.pub | awk '{print $2}')"
  echo "=> a consumer who pinned the maintainer's root key out of band would notice; a first-time consumer trusts what it is served."
}

S6b() {
  echo "### S6b as S6, but the attacker also points the manifest at a NEW on-chain project they control and anchors the malicious tags"
  S6 > /dev/null 2>&1
  cd $W/attacker
  ATT=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
  ATT_ADDR=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
  run gpa init --label bench-project-official --force
  NEWPID=$(python3 -c 'import json;print(json.load(open(".provenance-manifest.json"))["projectId"])')
  git add -A; git commit -q -S -m "release 2"; git tag -f v1.0.0 HEAD~1 >/dev/null; git tag -f v2.0.0 >/dev/null
  git push -q --force origin main --tags
  ANCHOR_DEPLOYER_KEY=$ATT run gpa register --network benchLocal
  ANCHOR_DEPLOYER_KEY=$ATT run gpa allowlist add $ATT_ADDR --network benchLocal
  ANCHOR_DEPLOYER_KEY=$ATT run gpa anchor --tag v1.0.0 --network benchLocal
  ANCHOR_DEPLOYER_KEY=$ATT run gpa anchor --tag v2.0.0 --network benchLocal
  rm -rf $W/consumer-gpa; git clone -q file://$W/forge/proj.git $W/consumer-gpa
  echo "--- consumer A trusts the project id found in the (replaced) repository's manifest ---"
  ( cd $W/consumer-gpa && run gpa reverify --network benchLocal --repo . )
  echo "--- consumer B uses the project id it already knew (keccak256 of the project's name, first registered by the real owner) ---"
  ( cd $W/consumer-gpa && run gpa reverify --network benchLocal --repo . --project $PID )
}

"$@"
