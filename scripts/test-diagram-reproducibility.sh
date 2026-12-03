#!/usr/bin/env bash
# Same source/config/toolchain must not dirty tracked diagrams on every build.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
node --test DOT-Docs/scripts/test-diagram-clarity.mjs
scratch="$(mktemp -d)"
trap 'rm -r -- "$scratch"' EXIT
for source in DOT-Docs/modules/dot-design/attachments/diagrams/*.mmd; do
    diagram="$(basename "$source" .mmd)"
    for pass in first second; do
        mmdc -i "$source" \
            -o "$scratch/$diagram-$pass.svg" -c DOT-Docs/mermaid-config.json \
            -p DOT-Docs/mermaid-puppeteer-config.json -b transparent
    done
    cmp "$scratch/$diagram-first.svg" "$scratch/$diagram-second.svg"
done
echo 'Class and flowchart SVG regeneration is byte-for-byte reproducible.'
