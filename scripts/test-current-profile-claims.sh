#!/usr/bin/env bash
set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"

ruby DOT-Docs/scripts/check-cli-release-docs.rb
ruby DOT-Docs/scripts/test-cli-release-docs.rb
ruby DOT-Docs/scripts/test-adoption-guidance.rb
python3 -B DOT-Docs/scripts/test-adoption-optional-checkout.py
ruby DOT-Docs/scripts/test-workflow-impact.rb
python3 scripts/test-ci-change-scope.py
python3 DOT-Testing/authoring/test-tutorial.py
node --test DOT-Docs/scripts/test-tutorial-model.mjs
node --test DOT-Docs/scripts/test-docs-consistency.mjs
ruby DOT-Docs/scripts/test-readme-entrypoints.rb
node DOT-Docs/scripts/model-reference.mjs --check-public
node --test DOT-Docs/scripts/test-model-reference.mjs

# GitHub needs inline fences; keep the detailed views tied to their source assets.
node DOT-Docs/scripts/render-domain-reference.mjs --check
diagrams=(domain-a4 domain-complete domain-interfaces domain-runtime domain-composition)
test "$(grep -c '^```mermaid$' DOT-Domain/README.md)" -eq "${#diagrams[@]}"
for index in "${!diagrams[@]}"; do
    diff -u "DOT-Docs/modules/dot-design/attachments/diagrams/${diagrams[$index]}.mmd" \
      <(awk -v selected="$((index + 1))" '
        /^```mermaid$/ {count++; diagram=1; next}
        diagram && /^```$/ {diagram=0; next}
        diagram && count == selected {print}
      ' DOT-Domain/README.md)
done

profile="DOT-Testing/acceptance/composition/v1/profile.json"
acceptance_readme="DOT-Testing/acceptance/composition/v1/README.md"
roadmap=".agents/plans/PLANS.md"
compose_plan=".agents/plans/DOT-Compose.PLANS.md"
probe_decision=".agents/decisions/composition-active-probes.md"
verification="DOT-Docs/modules/dot-design/pages/verification-and-examples.adoc"
guided_demo="DOT-Docs/modules/dot-design/pages/guided-demo.adoc"

expect_text() {
    local file="$1" text="$2"
    if ! grep -Fq -- "$text" "$file"; then
        echo "Current-profile documentation is missing from $file: $text" >&2
        exit 1
    fi
}

wire_count="$(jq -er '.contracts.matrixWireCount' "$profile")"
test "$wire_count" = 21

jq -e '
  ([
    "grpc-unary-no-side-effects-reflection",
    "grpc-server-streaming-no-side-effects-reflection",
    "grpc-client-streaming-no-side-effects-reflection",
    "grpc-bidirectional-streaming-no-side-effects-reflection",
    "asyncapi-mqtt-correlated-delivery",
    "asyncapi-nats-correlated-delivery",
    "asyncapi-kafka-correlated-delivery",
    "asyncapi-amqp-0-9-1-correlated-delivery"
  ] - .supported.probes) == []' "$profile" >/dev/null

jq -e '
  ([.runtimes[] | select(.upgradeLifecycle) | .adapter] | sort) ==
    (["docker-image", "docker-compose", "kubernetes-manifest", "wasm-module"] | sort)
  and ([.runtimes[] | select(.adapter == "helm-chart" or .adapter == "vagrantfile")
    | .upgradeLifecycle] == [false, false])' "$profile" >/dev/null

expect_text "$acceptance_readme" "exercises the ${wire_count}-wire"
# Updating an honestly reviewed date must not require editing a second copy in
# this guard. Require one real ISO date; retain all substantive profile checks.
review_date="$(sed -n 's/^Last reviewed: //p' "$roadmap")"
if [[ "$(grep -c '^Last reviewed: ' "$roadmap")" != 1 ]] || ! [[ "$review_date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || ! date --date="$review_date" +%F >/dev/null 2>&1; then
    echo "Roadmap must contain exactly one valid ISO Last reviewed date" >&2
    exit 1
fi
expect_text "$roadmap" '## Adoption-first priorities'
expect_text "$roadmap" "Implementation status: complete through the Linux \`0.2.4\` release boundary."
expect_text "$roadmap" 'Unary, client-streaming, server-streaming, and bidirectional gRPC probes require'
expect_text "$roadmap" 'official MQTT, NATS, Kafka, or AMQP 0-9-1 binding'
expect_text "$compose_plan" 'finite side-effect-free unary/client/server/bidirectional gRPC'
expect_text "$compose_plan" 'AsyncAPI MQTT/NATS/Kafka/AMQP 0-9-1 deliveries'
expect_text "$probe_decision" 'finite unary/client/server/bidirectional'
expect_text "$probe_decision" 'AsyncAPI MQTT/NATS/Kafka/AMQP 0-9-1 fixtures'
expect_text "$verification" 'A standards-native test producer and four real brokers prove GraphQL query'
expect_text "$verification" 'Go statement coverage overall and for every package containing executable statements.'
if grep -Fq 'no artificial 100% threshold' "$verification"; then
    echo "Stale coverage policy remains in $verification" >&2
    exit 1
fi
expect_text "$guided_demo" "carries ${wire_count} Channels"

if grep -Fq 'exercises the 15-wire' "$acceptance_readme"; then
    echo "Stale 15-wire acceptance claim remains in $acceptance_readme" >&2
    exit 1
fi
if sed -n '1,100p' "$compose_plan" | grep -Fq 'side-effect-free unary gRPC methods'; then
    echo "Stale unary-only gRPC summary remains in $compose_plan" >&2
    exit 1
fi
if grep -Fq 'A real producer and three brokers' "$verification"; then
    echo "Stale three-broker claim remains in $verification" >&2
    exit 1
fi

echo "Current documentation matches the Composition v1 acceptance profile."
