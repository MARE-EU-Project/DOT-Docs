#!/usr/bin/env bash
set -euo pipefail

publish_dir="${1:?usage: push-gh-pages.sh <checkout-directory>}"
attempts="${DOT_DOCS_PUSH_ATTEMPTS:-5}"

if [[ ! -d "$publish_dir/.git" ]]; then
  echo "publication checkout is not a Git repository: $publish_dir" >&2
  exit 2
fi
if [[ ! "$attempts" =~ ^[1-9][0-9]*$ ]]; then
  echo "DOT_DOCS_PUSH_ATTEMPTS must be a positive integer" >&2
  exit 2
fi

for ((attempt = 1; attempt <= attempts; attempt++)); do
  git -C "$publish_dir" fetch origin gh-pages
  git -C "$publish_dir" rebase origin/gh-pages
  if git -C "$publish_dir" push origin HEAD:gh-pages; then
    exit 0
  fi
  if ((attempt < attempts)); then
    echo "gh-pages advanced during publication; retrying ($attempt/$attempts)" >&2
    sleep "$attempt"
  fi
done

echo "failed to publish gh-pages after $attempts attempts" >&2
exit 1
