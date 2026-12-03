#!/usr/bin/env bash
# Extra hidden-release cases, added 3 Dec 2026 to separate what each extra step does.
source <bench>/lib.sh

gittuf_view() {  # what a fresh gittuf user can see in the log about v2.0.0
  ( cd $W/consumer-gittuf
    echo "--- gittuf log entries mentioning v2.0.0, as a fresh user sees them ---"
    git log --format='%h %s%n%b' refs/gittuf/reference-state-log | grep -B1 -A1 "refs/tags/v2.0.0" || echo "(no log entry for v2.0.0)" )
}

S3a() {
  echo "### S3a remove ONLY the release tag at the forge (log and main untouched)"
  reset_world
  F=$W/forge/proj.git
  run git -C $F update-ref -d refs/tags/v2.0.0
  consumer_checks
  gittuf_view
}

S3b() {
  echo "### S3b remove the tag AND cut the gittuf log back to the v1.0.0 entry (main untouched)"
  reset_world
  F=$W/forge/proj.git
  RSL_V1=$(git -C $F log --format='%H %B' refs/gittuf/reference-state-log | awk '/^[0-9a-f]{40} RSL/{h=$1} /ref: refs\/tags\/v1.0.0/{print h; exit}')
  run git -C $F update-ref -d refs/tags/v2.0.0
  run git -C $F update-ref refs/gittuf/reference-state-log $RSL_V1
  consumer_checks
  gittuf_view
}

S7() {
  echo "### S7 attacker with push access pushes an unauthorised commit to main (no release involved)"
  reset_world
  git clone -q file://$W/forge/proj.git $W/attacker && cd $W/attacker && ident . attacker
  echo "malicious change on main" > app.txt; git commit -q -am "sneaky change"
  run git push -q origin main
  consumer_checks
}

S8() {
  echo "### S8 attacker with push access creates a new release tag v3.0.0 on a malicious commit"
  reset_world
  git clone -q file://$W/forge/proj.git $W/attacker && cd $W/attacker && ident . attacker
  echo "malicious release 3" > app.txt; git commit -q -am "release 3"
  git tag v3.0.0; run git push -q origin v3.0.0
  echo "--- consumer using gittuf ---"
  run gittuf clone file://$W/forge/proj.git $W/consumer-gittuf
  ( cd $W/consumer-gittuf && run gittuf verify-ref refs/tags/v3.0.0 )
  echo "--- consumer using the framework ---"
  run git clone -q file://$W/forge/proj.git $W/consumer-gpa
  ( cd $W/consumer-gpa && run gpa reverify --network benchLocal --repo . && run gpa verify --ref v3.0.0 --tag v3.0.0 --network benchLocal )
}

"$@"
