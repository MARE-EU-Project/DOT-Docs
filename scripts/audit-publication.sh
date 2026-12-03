#!/usr/bin/env bash

set -euo pipefail

site_dir="${1:-DOT-Docs/build/site}"

if [[ ! -d "$site_dir" ]]; then
  echo "Documentation output directory does not exist: $site_dir" >&2
  exit 1
fi

if [[ ! -f "$site_dir/index.html" ]]; then
  echo "Documentation output is missing index.html: $site_dir" >&2
  exit 1
fi

# VERSION can advance before a release is tagged. Audit the immutable stable
# sources selected by the playbook, not an unpublished source-version label.
stable_tags="$(git tag --list '0.*' | grep -E '^0\.[0-9]+\.[0-9]+$' | grep -Ev '^0\.1\.' || true)"
if [[ -z "$stable_tags" ]]; then
  echo 'No stable documentation tags found; fetch the complete tag history.' >&2
  exit 1
fi
while IFS= read -r release_version; do
  release_start="$site_dir/DOT-Design/$release_version/dot-design/index.html"
  if [[ ! -f "$release_start" ]]; then
    echo "Documentation output is missing the immutable $release_version release: $release_start" >&2
    exit 1
  fi
done <<< "$stable_tags"

descriptor_version="$(sed -n 's/^version: //p' DOT-Docs/antora.yml)"
if ! grep -Fq "url=DOT-Design/$descriptor_version/dot-design/index.html" "$site_dir/index.html"; then
  echo "Documentation landing page must open $descriptor_version by default." >&2
  exit 1
fi
if [[ "$descriptor_version" == "next" ]]; then
  development_start="$site_dir/DOT-Design/next/dot-design/index.html"
  if [[ ! -f "$development_start" ]]; then
    echo "Documentation output is missing the development version: $development_start" >&2
    exit 1
  fi
  if [[ ! -s "$site_dir/DOT-Design/next/dot-cli/index.html" ]] ||
     ! grep -Fq 'href="../dot-cli/index.html"' "$development_start"; then
    echo "Documentation output is missing the DOT-CLI page or sidebar entry." >&2
    exit 1
  fi
  development_pdf="$site_dir/DOT-Design/next/_exports/DOT-Design-next.pdf"
  if [[ ! -s "$development_pdf" ]]; then
    echo "Documentation output is missing the Next PDF: $development_pdf" >&2
    exit 1
  fi
fi

unsafe_files="$({
  find "$site_dir" -type f \
    \( -name '.env' -o -name '.env.*' -o -name '*.key' -o -name '*.pem' \
       -o -name 'id_rsa' -o -name 'id_ed25519' \) -print
})"

if [[ -n "$unsafe_files" ]]; then
  echo "Refusing to publish files that may contain credentials:" >&2
  echo "$unsafe_files" >&2
  exit 1
fi

credential_pattern='-----BEGIN ([A-Z ]+ )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}'
if grep -RIEq --binary-files=without-match -- "$credential_pattern" "$site_dir"; then
  echo "Refusing to publish generated output containing credential-like material." >&2
  grep -RIEln --binary-files=without-match -- "$credential_pattern" "$site_dir" >&2
  exit 1
fi

local_path_pattern='/home/[^/[:space:]]+|/mnt/[A-Za-z0-9._/-]+'
if grep -RIEq --binary-files=without-match -- "$local_path_pattern" "$site_dir"; then
  echo "Refusing to publish generated output containing local filesystem paths." >&2
  grep -RIEln --binary-files=without-match -- "$local_path_pattern" "$site_dir" >&2
  exit 1
fi

if [[ "$descriptor_version" == "next" ]]; then
  site_url="$(ruby -ryaml -e 'print YAML.load_file(ARGV.fetch(0)).fetch("site").fetch("url")' DOT-Docs/antora-playbook.yaml)"
  python3 "$(dirname "${BASH_SOURCE[0]}")/check-rendered-links.py" "$site_dir" "$site_url"
fi
ruby DOT-Docs/scripts/check-cli-release-docs.rb "$site_dir"
echo "Public documentation audit passed: $site_dir"
