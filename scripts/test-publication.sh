#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
python3 "$root_dir/DOT-Docs/scripts/test-rendered-links.py"
helper="$root_dir/DOT-Docs/scripts/push-gh-pages.sh"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

# Audit negative controls need known release history, not whatever tags happen
# to be present in the caller's checkout. Badge-only jobs deliberately use a
# depth-one checkout; actual site publication still audits its real history.
audit_source="$tmp_dir/audit-source"
mkdir -p "$audit_source/DOT-Docs"
cp "$root_dir/DOT-Docs/antora.yml" "$audit_source/DOT-Docs/antora.yml"
git -C "$audit_source" init -q
git -C "$audit_source" config user.name test
git -C "$audit_source" config user.email test@example.invalid
git -C "$audit_source" add DOT-Docs
git -C "$audit_source" commit -qm 'Publication audit fixture'
git -C "$audit_source" tag 0.2.3
git -C "$audit_source" tag 0.3.0

audit_fixture() {
  (cd "$audit_source" && bash "$root_dir/DOT-Docs/scripts/audit-publication.sh" "$1")
}

assert_group() {
  local workflow="$1"
  local expected="$2"
  grep -Fq "group: $expected" "$root_dir/.github/workflows/$workflow" || {
    echo "$workflow must use concurrency group $expected" >&2
    exit 1
  }
}

assert_helper() {
  local workflow="$1"
  # Match the literal workflow command, including its runtime variable reference.
  # shellcheck disable=SC2016
  grep -Fq 'bash DOT-Docs/scripts/push-gh-pages.sh "$publish_dir"' "$root_dir/.github/workflows/$workflow" || {
    echo "$workflow must publish through push-gh-pages.sh" >&2
    exit 1
  }
}

assert_authenticated_checkout() {
  local workflow="$1"
  grep -Fq 'path: .dot-docs-publish' "$root_dir/.github/workflows/$workflow" || {
    echo "$workflow must use the authenticated DOT-Docs publication checkout" >&2
    exit 1
  }
  if grep -Fq 'gh auth setup-git' "$root_dir/.github/workflows/$workflow"; then
    echo "$workflow must not depend on a host-installed GitHub CLI" >&2
    exit 1
  fi
}

assert_versioned_site_checkout() {
  local workflow="$1"
  grep -Fq 'fetch-depth: 0' "$root_dir/.github/workflows/$workflow" || {
    echo "$workflow must fetch complete tag history for versioned Antora publication" >&2
    exit 1
  }
}

assert_bounded_badge_publication() {
  local workflow="$root_dir/.github/workflows/readable-badges.yml"
  grep -Fq 'cron: "*/15 * * * *"' "$workflow" || {
    echo "Readable badges must use the bounded 15-minute refresh schedule" >&2
    exit 1
  }
  if grep -Fq 'workflow_run:' "$workflow"; then
    echo "Readable badges must not consume one runner job per completed workflow" >&2
    exit 1
  fi
  grep -Fq 'cancel-in-progress: true' "$workflow" || {
    echo "Overlapping readable-badge refreshes must be coalesced" >&2
    exit 1
  }
}

assert_versioned_content_sources() {
  local playbook="$root_dir/DOT-Docs/antora-playbook.yaml"
  grep -Fxq '  start_page: next@DOT-Design:dot-design:index.adoc' "$playbook" || {
    echo "Antora must open Next by default without changing stable-version precedence" >&2
    exit 1
  }
  grep -Fq 'branches: HEAD' "$playbook" || {
    echo "Antora must publish the current worktree as the development version" >&2
    exit 1
  }
  local descriptor="$root_dir/DOT-Docs/antora.yml"
  grep -Fxq '  - modules/dot-cli/nav.adoc' "$descriptor" || {
    echo "Antora must register the DOT-CLI sidebar section" >&2
    exit 1
  }
  grep -Fxq '.DOT-CLI' "$root_dir/DOT-Docs/modules/dot-cli/nav.adoc" || {
    echo "The CLI navigation must expose a top-level DOT-CLI heading" >&2
    exit 1
  }
  test -s "$root_dir/DOT-Docs/modules/dot-cli/pages/index.adoc" || {
    echo "The DOT-CLI sidebar must have a real overview page" >&2
    exit 1
  }
  local descriptor_version release_version
  descriptor_version="$(sed -n 's/^version: //p' "$descriptor")"
  release_version="$(tr -d '[:space:]' < "$root_dir/VERSION")"
  if [[ "$descriptor_version" == "next" ]]; then
    grep -Fq 'display_version: Next' "$descriptor" || {
      echo "The next component must use the display label Next" >&2
      exit 1
    }
    grep -Fq 'prerelease: true' "$descriptor" || {
      echo "The development component must not replace the latest stable version" >&2
      exit 1
    }
  elif [[ "$descriptor_version" != "$release_version" ]]; then
    echo "A release component version must match VERSION" >&2
    exit 1
  fi
}

assert_release_tag_deduplication() {
  local fixture="$tmp_dir/release-tag-fixture"
  local source="$tmp_dir/docs-source"
  local prepared="$fixture/prepared.yaml"
  local release_commit
  mkdir -p "$fixture/DOT-Docs" "$source/scripts"
  printf 'version: 0.2.3\n' > "$fixture/DOT-Docs/antora.yml"
  git -C "$fixture" init -q
  git -C "$fixture" config user.name test
  git -C "$fixture" config user.email test@example.invalid
  git -C "$fixture" add DOT-Docs
  git -C "$fixture" commit -qm 'In-tree release'
  git -C "$fixture" tag 0.2.3
  git -C "$fixture" tag 0.1.0
  git -C "$fixture" tag 0.2.4-rc.1
  git -C "$fixture" rm -qr DOT-Docs

  cp "$root_dir/DOT-Docs/antora-playbook.yaml" "$source/"
  cp "$root_dir/DOT-Docs/scripts/prepare-antora-playbook.sh" "$source/scripts/"
  printf 'version: 0.3.0\n' > "$source/antora.yml"
  git -C "$source" init -q
  git -C "$source" config user.name test
  git -C "$source" config user.email test@example.invalid
  git -C "$source" add .
  git -C "$source" commit -qm 'Stable docs source'
  release_commit="$(git -C "$source" rev-parse HEAD)"

  git -C "$fixture" -c protocol.file.allow=always submodule add -q "$source" DOT-Docs
  git -C "$fixture" commit -qm 'Pin stable docs source'
  bash "$fixture/DOT-Docs/scripts/prepare-antora-playbook.sh" "$prepared"
  grep -Fxq '      branches: HEAD' "$prepared"
  grep -Fxq '  start_page: 0.3.0@DOT-Design:dot-design:index.adoc' "$prepared"

  git -C "$fixture" tag 0.3.0
  bash "$fixture/DOT-Docs/scripts/prepare-antora-playbook.sh" "$prepared"
  if grep -Fq 'branches: HEAD' "$prepared"; then
    echo "A tagged release must not aggregate its identical HEAD worktree twice" >&2
    exit 1
  fi
  grep -Fxq "        - \"$release_commit\"" "$prepared"
  grep -Fxq '        - "0.2.3"' "$prepared"
  if grep -Eq '0\.1\.0|0\.2\.4-rc\.1' "$prepared"; then
    echo "Antora must exclude pre-documentation and prerelease tags" >&2
    exit 1
  fi

  printf 'version: next\n' > "$fixture/DOT-Docs/antora.yml"
  bash "$fixture/DOT-Docs/scripts/prepare-antora-playbook.sh" "$prepared"
  grep -Fxq '      branches: HEAD' "$prepared"
  grep -Fxq '  start_page: next@DOT-Design:dot-design:index.adoc' "$prepared"
}

add_stable_release_pages() {
  local fixture="$1" release_version
  mkdir -p "$fixture"
  while IFS= read -r release_version; do
    mkdir -p "$fixture/DOT-Design/$release_version/dot-design"
    touch "$fixture/DOT-Design/$release_version/dot-design/index.html"
  done < <(git -C "$audit_source" tag --list '0.*' | grep -E '^0\.[0-9]+\.[0-9]+$' | grep -Ev '^0\.1\.')
}

assert_missing_tag_history_is_rejected() {
  local source="$tmp_dir/tagless-source" fixture="$tmp_dir/tagless-site"
  mkdir -p "$source" "$fixture"
  git -C "$source" init -q
  touch "$fixture/index.html"
  if (cd "$source" && bash "$root_dir/DOT-Docs/scripts/audit-publication.sh" "$fixture") > "$tmp_dir/tagless-audit.log" 2>&1; then
    echo 'Publication audit accepted missing stable-tag history' >&2
    exit 1
  fi
  grep -Fq 'No stable documentation tags found; fetch the complete tag history.' "$tmp_dir/tagless-audit.log"
}

assert_missing_stable_release_is_rejected() {
  local fixture="$tmp_dir/missing-stable" page
  add_stable_release_pages "$fixture"
  touch "$fixture/index.html"
  for page in "$fixture"/DOT-Design/*/dot-design/index.html; do
    mv "$page" "$page.saved"
    if audit_fixture "$fixture" > "$tmp_dir/stable-audit.log" 2>&1; then
      echo 'Publication audit accepted missing stable-tag documentation' >&2
      exit 1
    fi
    grep -Fq "release: $page" "$tmp_dir/stable-audit.log"
    mv "$page.saved" "$page"
  done
}

assert_wrong_landing_page_is_rejected() {
  local fixture="$tmp_dir/wrong-landing"
  add_stable_release_pages "$fixture"
  printf '<meta http-equiv="refresh" content="0; url=DOT-Design/obsolete/dot-design/index.html">\n' > "$fixture/index.html"
  if audit_fixture "$fixture" > "$tmp_dir/landing-audit.log" 2>&1; then
    echo "Publication audit accepted a landing page pointing to another version" >&2
    exit 1
  fi
  grep -Fq 'Documentation landing page must open' "$tmp_dir/landing-audit.log" || {
    cat "$tmp_dir/landing-audit.log" >&2
    echo "Expected the landing-page guard, not an unrelated audit failure" >&2
    exit 1
  }
}

assert_missing_cli_navigation_is_rejected() {
  # Stable-tag content stays immutable; this section is introduced in Next.
  grep -Fxq 'version: next' "$root_dir/DOT-Docs/antora.yml" || return 0
  local fixture="$tmp_dir/missing-cli"
  add_stable_release_pages "$fixture"
  mkdir -p "$fixture/DOT-Design/next/dot-design" "$fixture/DOT-Design/next/dot-cli"
  printf '<meta http-equiv="refresh" content="0; url=DOT-Design/next/dot-design/index.html">\n' > "$fixture/index.html"
  printf '<a href="../dot-cli/index.html">CLI overview</a>\n' > "$fixture/DOT-Design/next/dot-design/index.html"
  for missing in page sidebar; do
    if [[ "$missing" == sidebar ]]; then
      printf '<h1>CLI overview</h1>\n' > "$fixture/DOT-Design/next/dot-cli/index.html"
      printf '<h1>Overview without a CLI link</h1>\n' > "$fixture/DOT-Design/next/dot-design/index.html"
    fi
    if audit_fixture "$fixture" > "$tmp_dir/cli-audit.log" 2>&1; then
      echo "Publication audit accepted a missing CLI $missing" >&2
      exit 1
    fi
    grep -Fq 'Documentation output is missing the DOT-CLI page or sidebar entry.' "$tmp_dir/cli-audit.log" || {
      cat "$tmp_dir/cli-audit.log" >&2
      echo "Expected the CLI navigation guard, not an unrelated audit failure" >&2
      exit 1
    }
  done
}

assert_group docs-pages.yml dot-docs-pages-site
assert_group coverage.yml dot-docs-pages-coverage
assert_group readable-badges.yml dot-docs-pages-badges
assert_helper docs-pages.yml
assert_helper coverage.yml
assert_helper readable-badges.yml
assert_authenticated_checkout docs-pages.yml
assert_authenticated_checkout coverage.yml
assert_authenticated_checkout readable-badges.yml
assert_versioned_site_checkout docs-pages.yml
assert_versioned_content_sources
assert_release_tag_deduplication
assert_missing_tag_history_is_rejected
assert_missing_stable_release_is_rejected
assert_wrong_landing_page_is_rejected
assert_missing_cli_navigation_is_rejected
assert_bounded_badge_publication

remote="$tmp_dir/remote.git"
seed="$tmp_dir/seed"
site_writer="$tmp_dir/site-writer"
badge_writer="$tmp_dir/badge-writer"

git init --bare "$remote" >/dev/null
git clone "$remote" "$seed" >/dev/null 2>&1
git -C "$seed" switch --orphan gh-pages >/dev/null
git -C "$seed" config user.name test
git -C "$seed" config user.email test@example.invalid
printf 'seed\n' >"$seed/index.html"
git -C "$seed" add index.html
git -C "$seed" commit -m seed >/dev/null
git -C "$seed" push origin gh-pages >/dev/null

git clone --branch gh-pages "$remote" "$site_writer" >/dev/null 2>&1
git clone --branch gh-pages "$remote" "$badge_writer" >/dev/null 2>&1
for checkout in "$site_writer" "$badge_writer"; do
  git -C "$checkout" config user.name test
  git -C "$checkout" config user.email test@example.invalid
done

printf 'site\n' >"$site_writer/site.html"
git -C "$site_writer" add site.html
git -C "$site_writer" commit -m site >/dev/null

mkdir -p "$badge_writer/badges"
printf 'badge\n' >"$badge_writer/badges/status.json"
git -C "$badge_writer" add badges/status.json
git -C "$badge_writer" commit -m badge >/dev/null
git -C "$badge_writer" push origin gh-pages >/dev/null

DOT_DOCS_PUSH_ATTEMPTS=2 bash "$helper" "$site_writer" >/dev/null

git --git-dir="$remote" show gh-pages:site.html | grep -Fxq site
git --git-dir="$remote" show gh-pages:badges/status.json | grep -Fxq badge

if [[ "${DOT_DOCS_PUBLICATION_SHALLOW_CHILD:-0}" != 1 ]]; then
  # Reproduce actions/checkout fetch-depth: 1, including no release tags and a
  # nondefault temporary directory. Copy this script so uncommitted fixes are
  # exercised too; no real source refs or publication remotes are mutated.
  shallow="$tmp_dir/shallow-checkout"
  git clone --quiet --depth 1 --no-tags "file://$root_dir" "$shallow"
  if git -C "$shallow" ls-tree HEAD -- DOT-Docs | grep -q '^160000 '; then
    git -C "$shallow" -c protocol.file.allow=always \
      -c "submodule.DOT-Docs.url=$root_dir/DOT-Docs" \
      submodule update --init --single-branch -- DOT-Docs >/dev/null
  fi
  cp "${BASH_SOURCE[0]}" "$shallow/DOT-Docs/scripts/test-publication.sh"
  cp "$root_dir/DOT-Docs/antora-playbook.yaml" "$shallow/DOT-Docs/"
  cp "$root_dir/DOT-Docs/scripts/"{prepare-antora-playbook.sh,check-rendered-links.py,test-rendered-links.py} \
    "$shallow/DOT-Docs/scripts/"
  test "$(git -C "$shallow" rev-parse --is-shallow-repository)" = true
  test -z "$(git -C "$shallow" tag --list)"
  mkdir -p "$tmp_dir/runner temporary files"
  if ! TMPDIR="$tmp_dir/runner temporary files" DOT_DOCS_PUBLICATION_SHALLOW_CHILD=1 \
      bash "$shallow/DOT-Docs/scripts/test-publication.sh" > "$tmp_dir/shallow.log" 2>&1; then
    cat "$tmp_dir/shallow.log" >&2
    echo 'Publication tests failed in a tag-free shallow checkout.' >&2
    exit 1
  fi
  grep -Fq 'Publication concurrency tests passed.' "$tmp_dir/shallow.log"
  echo 'Publication tests passed in a depth-one checkout without tags.'
fi

echo "Publication concurrency tests passed."
