#!/usr/bin/env bash
# On a failed render, push logs/ to the render-logs branch (logs/<run>/<job>/) so Claude can read it with git.
set -x
d="/tmp/logs/$GITHUB_RUN_ID/$1"; mkdir -p "$d"; cp -r logs/. "$d/" 2>/dev/null; echo "$GITHUB_SHA" > "$d/sha.txt"
git config user.name render-bot; git config user.email render-bot@users.noreply.github.com
git stash -uq 2>/dev/null
for try in 1 2 3; do
  if git fetch -q --depth 1 origin render-logs; then git checkout -qf -B render-logs origin/render-logs
  else git checkout -qf --orphan render-logs && git rm -rqf --cached . ; fi
  mkdir -p "logs/$GITHUB_RUN_ID/$1" && cp -r "$d/." "logs/$GITHUB_RUN_ID/$1/"
  git add "logs/$GITHUB_RUN_ID/$1" && git commit -qm "log $GITHUB_RUN_ID $1" && git push -q origin HEAD:render-logs && exit 0
  sleep $((RANDOM % 10 + 3))
done
