#!/usr/bin/env bash
set -euo pipefail

docs_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
root_dir="$(git -C "$docs_dir" rev-parse --show-superproject-working-tree)"
source_playbook="$docs_dir/antora-playbook.yaml"
output_playbook="${1:?usage: prepare-antora-playbook.sh OUTPUT}"
descriptor_version="$(sed -n 's/^version: //p' "$docs_dir/antora.yml")"
docs_head="$(git -C "$docs_dir" rev-parse HEAD)"
legacy_tags=()
release_commits=()
branches=HEAD

if [[ -n "$root_dir" ]]; then
  while IFS= read -r tag; do
    [[ "$tag" =~ ^0\.[0-9]+\.[0-9]+$ && "$tag" != 0.1.* ]] || continue
    entry="$(git -C "$root_dir" ls-tree "refs/tags/$tag" -- DOT-Docs)"
    case "$entry" in
      '040000 tree '*)
        legacy_tags+=("$tag")
        ;;
      '160000 commit '*)
        read -r _ _ commit _ <<< "$entry"
        version="$(git -C "$docs_dir" show "$commit:antora.yml" | sed -n 's/^version: //p')" || {
          echo "Missing DOT-Docs commit $commit for DOT-Design $tag; fetch DOT-Docs main." >&2
          exit 1
        }
        if [[ "$version" != "$tag" ]]; then
          echo "DOT-Design $tag pins DOT-Docs $commit with version '$version'." >&2
          exit 1
        fi
        release_commits+=("$commit")
        # A stable checkout is already supplied by its immutable commit.
        if [[ "$commit" == "$docs_head" && "$tag" == "$descriptor_version" ]]; then
          branches='[]'
        fi
        ;;
      *)
        echo "DOT-Design $tag has no documentation source." >&2
        exit 1
        ;;
    esac
  done < <(git -C "$root_dir" tag --list '0.*')
fi

# Insert the other versions beside the docs worktree, using only release refs
# pinned by DOT-Design. The playbook lives in DOT-Docs, even when run from Design.
{
  while IFS= read -r line; do
    case "$line" in
      '  start_page: '*)
        printf '  start_page: %s@DOT-Design:dot-design:index.adoc\n' "$descriptor_version"
        ;;
      '      branches: HEAD')
        printf '      branches: %s\n' "$branches"
        if (( ${#release_commits[@]} )); then
          printf '      commits:\n'
          printf '        - "%s"\n' "${release_commits[@]}"
        fi
        ;;
      'output:')
        if (( ${#legacy_tags[@]} )); then
          printf '    - url: ./..\n      branches: []\n      start_paths: [DOT-Docs]\n      edit_url: false\n      tags:\n'
          printf '        - "%s"\n' "${legacy_tags[@]}"
        fi
        printf '%s\n' "$line"
        ;;
      *)
        printf '%s\n' "$line"
        ;;
    esac
  done < "$source_playbook"
} > "$output_playbook"
