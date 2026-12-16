#!/usr/bin/env bash
# Antora and the rehearsal harness consume the tagged excerpts below the dispatcher.
# shellcheck disable=SC2317
# Tagged lesson excerpts, executed individually by the tutorial acceptance test.
# Run only the named Lesson 4 operation. The marked excerpts remain the
# single source used by the documentation and tutorial tests.
set -euo pipefail

case "${1:-}" in
  prepare) sections=(dashboard-inputs) ;;
  start) sections=(dashboard-run) ;;
  verify) sections=(dashboard-ready dashboard-query) ;;
  *) printf 'Usage: bash %s {prepare|start|verify}\n' "$0" >&2; exit 2 ;;
esac
test "$#" -eq 1
: "${LAB:?Resume your Lesson 3 session first}"
case "$1" in
  prepare) : "${DOT_REPOSITORY:?Resume your Lesson 3 session first}" ;;
  start) : "${DOT_REPOSITORY:?Resume your Lesson 3 session first}" "${TUTORIAL_PORT:?Set the Prometheus port}" "${DASHBOARD_PORT:?Set the Grafana port}" ;;
  verify) : "${DASHBOARD_PORT:?Set the Grafana port}" "${HERO_GRAFANA_PASSWORD:?Set a lab password first}" ;;
esac

for section in "${sections[@]}"; do
  block="$(sed -n "/^# tag::$section\[\]$/,/^# end::$section\[\]$/p" "$0")"
  [[ -n "$block" ]] || { printf 'Missing tutorial section: %s\n' "$section" >&2; exit 1; }
  bash -euo pipefail -c "$block"
done
exit 0

# tag::workspace[]
# Start in the matching DOT-Repository checkout, in Bash.
set -o pipefail
DOT_REPOSITORY="$PWD" &&
PROMETHEUS_JSON="$(dotx repository resolve Prometheus@3.15.1 \
  --repository "$DOT_REPOSITORY")" &&
DOTX_TUTORIAL_CLI="$(command -v dotx)" &&
DOTX_TUTORIAL_CLI_SHA256="$(sha256sum "$DOTX_TUTORIAL_CLI" |
  cut -d ' ' -f 1)" &&
LAB_PARENT="${DOTX_TUTORIAL_WORKSPACE:-$HOME}" &&
LAB="$(mktemp -d "$LAB_PARENT/dot-zero-to-hero.XXXXXXXX")" &&
DOT_BUNDLE="$(dirname -- "$PROMETHEUS_JSON")" &&
DOT_NAME="hero-$RANDOM-$RANDOM" &&
DOTX_HTTP_PORT="${DOTX_HTTP_PORT:-18909}" &&
TUTORIAL_PORT="${TUTORIAL_PORT:-19041}" &&
DASHBOARD_PORT="${DASHBOARD_PORT:-13000}" &&
DOTX_TUTORIAL_DOCKER_ID="" &&
export DOTX_HTTP_PORT \
  XDG_CACHE_HOME="${XDG_CACHE_HOME:-$HOME/.cache}" &&
(umask 077; declare -p DOT_REPOSITORY LAB PROMETHEUS_JSON \
  DOT_BUNDLE DOT_NAME \
  DOTX_HTTP_PORT TUTORIAL_PORT DASHBOARD_PORT XDG_CACHE_HOME \
  DOTX_TUTORIAL_CLI DOTX_TUTORIAL_CLI_SHA256 \
  DOTX_TUTORIAL_DOCKER_ID > "$LAB/session.bash") &&
printf 'Your private workspace: %s\n' "$LAB" &&
printf 'Resume with: source %q\n' "$LAB/session.bash" &&
dotx version --verbose &&
git -C "$DOT_REPOSITORY" rev-parse HEAD
# end::workspace[]

# tag::resume[]
# Source your own saved session.bash first.
# Use the command printed in Lesson 1.
set -o pipefail
if [[ -n "${DOTX_TUTORIAL_CLI:-}" &&
      -n "${DOTX_TUTORIAL_CLI_SHA256:-}" &&
      -d "${LAB:-}" && -d "${DOT_REPOSITORY:-}" &&
      -n "${PROMETHEUS_JSON:-}" && -n "${DOT_BUNDLE:-}" &&
      -n "${DOT_NAME:-}" && -n "${XDG_CACHE_HOME:-}" &&
      -n "${DOTX_HTTP_PORT:-}" && -n "${TUTORIAL_PORT:-}" &&
      -n "${DASHBOARD_PORT:-}" &&
      -v DOTX_TUTORIAL_DOCKER_ID ]] &&
  test "$(sha256sum "$DOTX_TUTORIAL_CLI" | cut -d ' ' -f 1)" = \
    "$DOTX_TUTORIAL_CLI_SHA256" &&
  { test -z "$DOTX_TUTORIAL_DOCKER_ID" ||
    { current_docker_id="$(docker info --format '{{.ID}}')" &&
      test -n "$current_docker_id" &&
      test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; }; }; then
  DOTX_TUTORIAL_BIN_DIR="$(dirname -- "$DOTX_TUTORIAL_CLI")" &&
  export PATH="$DOTX_TUTORIAL_BIN_DIR:$PATH" &&
  dotx version --verbose &&
  printf 'Resumed existing workspace: %s\n' "$LAB"
else
  printf '%s\n' \
    'Saved session is incomplete, its CLI changed,' \
    'or Docker targets another daemon.' \
    'Source your own session.bash and recover the recorded binary' \
    'and Docker connection before managing this workspace.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::resume[]

# tag::save-session[]
(
set -euo pipefail
test -f "$LAB/session.bash" &&
test ! -L "$LAB/session.bash" &&
session_update="$(mktemp "$LAB/session.bash.XXXXXXXX")" &&
{
  trap 'rm -f -- "$session_update"' EXIT
  (umask 077; declare -p DOT_REPOSITORY LAB PROMETHEUS_JSON \
  DOT_BUNDLE DOT_NAME DOTX_HTTP_PORT TUTORIAL_PORT DASHBOARD_PORT \
  XDG_CACHE_HOME DOTX_TUTORIAL_CLI DOTX_TUTORIAL_CLI_SHA256 \
  DOTX_TUTORIAL_DOCKER_ID > "$session_update") &&
  chmod 0600 "$session_update" &&
  mv -- "$session_update" "$LAB/session.bash"
} &&
printf 'Saved the current ports in your existing session.\n'
)
# end::save-session[]

# tag::docker-target[]
# First live entry only; an existing recorded target must still match.
if [[ -v DOTX_TUTORIAL_DOCKER_ID ]] &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  { test -z "$DOTX_TUTORIAL_DOCKER_ID" ||
    test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; }; then
  (
  set -euo pipefail
  DOTX_TUTORIAL_DOCKER_ID="$current_docker_id"
  test -f "$LAB/session.bash" &&
  test ! -L "$LAB/session.bash" &&
  session_update="$(mktemp "$LAB/session.bash.XXXXXXXX")" &&
  {
    trap 'rm -f -- "$session_update"' EXIT
    (umask 077; declare -p DOT_REPOSITORY LAB PROMETHEUS_JSON \
    DOT_BUNDLE DOT_NAME DOTX_HTTP_PORT TUTORIAL_PORT DASHBOARD_PORT \
    XDG_CACHE_HOME DOTX_TUTORIAL_CLI DOTX_TUTORIAL_CLI_SHA256 \
    DOTX_TUTORIAL_DOCKER_ID > "$session_update") &&
    chmod 0600 "$session_update" &&
    mv -- "$session_update" "$LAB/session.bash"
  }
  ) &&
  DOTX_TUTORIAL_DOCKER_ID="$current_docker_id" &&
  printf 'Recorded the original Docker daemon for this workspace.\n'
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original session and Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::docker-target[]

# tag::first-check[]
(
set -euo pipefail
printf '%s\n' \
  'Checking Prometheus and the selected Docker Compose deployment;' \
  'nothing starts yet...'
dotx validate "$DOT_BUNDLE" \
  --repository "$DOT_REPOSITORY" --profile reusable
dotx inspect "$DOT_BUNDLE"
dotx run --detach "$DOT_BUNDLE" --deployment docker-compose \
  --name "$DOT_NAME" \
  --env "DOTX_HTTP_PORT=$DOTX_HTTP_PORT" --dry-run
printf '%s\n' \
  'Preview complete. Next: start this instance and check its API.'
)
# end::first-check[]

# tag::first-run[]
if test -n "${DOTX_TUTORIAL_DOCKER_ID:-}" &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; then
  printf '%s\n' \
    'Starting Prometheus; Docker may download its pinned image...'
  dotx run --detach "$DOT_BUNDLE" --deployment docker-compose \
    --name "$DOT_NAME" \
    --env "DOTX_HTTP_PORT=$DOTX_HTTP_PORT"
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::first-run[]

# tag::first-stop[]
if test -n "${DOTX_TUTORIAL_DOCKER_ID:-}" &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; then
  dotx destroy "$DOT_BUNDLE" --deployment docker-compose \
    --name "$DOT_NAME" &&
  remaining="$(docker ps -aq \
    --filter "label=com.docker.compose.project=$DOT_NAME")" &&
  test -z "$remaining" &&
  remaining="$(docker network ls -q \
    --filter "label=com.docker.compose.project=$DOT_NAME")" &&
  test -z "$remaining" &&
  remaining="$(docker volume ls -q \
    --filter "label=com.docker.compose.project=$DOT_NAME")" &&
  test -z "$remaining" &&
  printf 'Cleanup verified: %s\n' \
    'Prometheus containers, network and volumes are absent.'
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::first-stop[]

# tag::author[]
(
set -euo pipefail
IMAGE="$(jq -r '.runtimes[].deployments[] |
  select(.id == "docker") | .manifest.image' "$PROMETHEUS_JSON")"
CONTRACT_URL="$(jq -r '.contracts[0].payload.url' "$PROMETHEUS_JSON")"
CONTRACT_SHA256="$(jq -r '.contracts[0].payload.sha256' \
  "$PROMETHEUS_JSON")"

printf '%s\n' \
  'Creating a private Prometheus definition' \
  'from the pinned official OpenAPI document...'
dotx new --from docker-image "$IMAGE" \
  --name Prometheus --version 3.15.1 --skill Metrics-Scraping \
  --service prometheus --port http:9090 \
  --contract-url "$CONTRACT_URL" --contract-sha256 "$CONTRACT_SHA256" \
  --contract-name HTTP --contract-standard OpenAPI \
  --contract-format YAML \
  --operation 'build-information=#/paths/~1status~1buildinfo/get' \
  --operation 'promql-query-api=#/paths/~1query/get' --bind http \
  --output "$LAB/base/dot.json"

dotx validate "$LAB/base/dot.json" \
  --repository "$DOT_REPOSITORY" --profile reusable
dotx inspect "$LAB/base/dot.json"
printf 'Draft verified: two provided Connectors.\n'
printf 'Follow their Contract references in %s/base/dot.json\n' "$LAB"
)
# end::author[]

# tag::complete[]
(
set -euo pipefail
set -o noclobber
mkdir "$LAB/prometheus"
jq --slurpfile product "$PROMETHEUS_JSON" '
  .connectors += [$product[0].connectors[] | select(.id == "scrape-target")]
  | .runtimes[0].deployments[0].services[0].ports[0].protocol = "HTTP"
  | .runtimes[0].deployments[0].services[0].config =
      ($product[0].runtimes[].deployments[] | select(.id == "docker")
       | .services[] | select(.id == "prometheus") | .config)
  | .runtimes[0].deployments +=
      [$product[0].runtimes[].deployments[]
       | select(.id == "docker-compose")]
' "$LAB/base/dot.json" > "$LAB/prometheus/dot.json"

dotx validate "$LAB/prometheus/dot.json" \
  --repository "$DOT_REPOSITORY" --profile reusable
dotx inspect "$LAB/prometheus/dot.json"
printf 'Definition verified: %s\n' \
  'three Connectors and two Docker deployment choices.'
printf 'Review the changes below.\n'
diff -u "$LAB/base/dot.json" "$LAB/prometheus/dot.json" ||
  test "$?" -eq 1
)
# end::complete[]

# tag::config[]
(
set -euo pipefail
set -o noclobber
cat > "$LAB/prometheus.yml" <<'YAML'
global:
  scrape_interval: 5s
scrape_configs:
  - job_name: node-exporter
    static_configs:
      - targets: [node-exporter:9100]
        labels:
          tutorial: zero-to-hero
YAML
chmod 0644 "$LAB/prometheus.yml"
)
# end::config[]

# tag::draft[]
MONITORING_TEMPLATE="$DOT_REPOSITORY/Compositions"
MONITORING_TEMPLATE+="/node-exporter-prometheus-monitoring"
MONITORING_TEMPLATE+="/composition.yaml"
dotx compose new --from "$MONITORING_TEMPLATE" \
  --repository "$DOT_REPOSITORY" --name zero-to-hero \
  --output "$LAB/composition.yaml" --yes
# end::draft[]

# The learner edits the draft as shown in the lesson before the next block.
# tag::review[]
(
set -euo pipefail
dotx compose validate "$LAB/composition.yaml" \
  --repository "$DOT_REPOSITORY"
dotx compose lock "$LAB/composition.yaml" --repository "$DOT_REPOSITORY"
dotx compose inspect "$LAB/composition.yaml" \
  --repository "$DOT_REPOSITORY" --locked
dotx compose topology "$LAB/composition.yaml" \
  --repository "$DOT_REPOSITORY" --locked
dotx compose apply "$LAB/composition.yaml" \
  --repository "$DOT_REPOSITORY" \
  --locked --dry-run --forward "prometheus/promql-query-api=$TUTORIAL_PORT"
printf 'Graph verified: two DOTs, one Edge. No service has started.\n'
)
# end::review[]

# tag::run[]
if test -n "${DOTX_TUTORIAL_DOCKER_ID:-}" &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; then
  printf '%s\n' \
    'Starting Node Exporter and your Prometheus;' \
    'the next check waits for their labelled scrape...'
  dotx compose apply "$LAB/composition.yaml" \
    --repository "$DOT_REPOSITORY" \
    --locked --forward "prometheus/promql-query-api=$TUTORIAL_PORT"
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::run[]

# tag::query[]
(
set -euo pipefail
set -o pipefail
scraped=false
started=$SECONDS
next_notice=$SECONDS
printf '%s\n' \
  'Checking the labelled Node Exporter scrape through Prometheus...'
for ((attempt=0; attempt<90; attempt++)); do
  if curl -q --noproxy 127.0.0.1 --fail --silent --max-time 3 --get \
    --data-urlencode \
    'query=up{job="node-exporter",tutorial="zero-to-hero"}' \
    "http://127.0.0.1:$TUTORIAL_PORT/api/v1/query" |
    jq -e '.status == "success" and
      any(.data.result[]?; .value[1] == "1")' >/dev/null; then
    scraped=true
    break
  fi
  if ((SECONDS >= next_notice)); then
    printf 'Waiting for the scrape: attempt %s/90, %ss elapsed\n' \
      "$((attempt + 1))" "$((SECONDS - started))"
    next_notice=$((SECONDS + 5))
  fi
  sleep 1
done
if ! $scraped; then
  printf '%s\n' \
    'Scrape check timed out. Inspect compose status, then run' \
    'the Lesson 3 cleanup block before retrying.' >&2
  exit 1
fi
curl -q --noproxy 127.0.0.1 --fail --silent --show-error --max-time 5 \
  "http://127.0.0.1:$TUTORIAL_PORT/api/v1/status/buildinfo" |
  jq -e '.status == "success" and .data.version == "3.15.1"'
dotx compose status "$LAB/composition.yaml" \
  --repository "$DOT_REPOSITORY"
printf 'Verified: your labelled Node Exporter scrape is up (value 1).\n'
printf 'Try the same query in Prometheus: http://127.0.0.1:%s/\n' \
  "$TUTORIAL_PORT"
)
# end::query[]

# tag::stop[]
if test -n "${DOTX_TUTORIAL_DOCKER_ID:-}" &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; then
  dotx compose destroy "$LAB/composition.yaml" \
    --repository "$DOT_REPOSITORY"
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::stop[]

# tag::dashboard-inputs[]
(
set -euo pipefail
set -o noclobber
GRAFANA_JSON="$(dotx repository resolve Grafana@13.3.0 \
  --repository "$DOT_REPOSITORY")"
dotx validate "$GRAFANA_JSON" --repository "$DOT_REPOSITORY" --profile reusable

cat > "$LAB/grafana-prometheus.yml" <<'YAML'
apiVersion: 1
datasources:
  - name: Prometheus
    uid: hero-prometheus
    type: prometheus
    access: proxy
    url: http://replaced-by-the-edge.invalid
    isDefault: true
YAML
cat > "$LAB/grafana-empty.yml" <<'YAML'
apiVersion: 1
datasources: []
YAML
chmod 0644 "$LAB/grafana-prometheus.yml" "$LAB/grafana-empty.yml"

dotx compose new --from "$DOT_REPOSITORY/Compositions/node-exporter-prometheus-monitoring/composition.yaml" \
  --repository "$DOT_REPOSITORY" --name hero-dashboard \
  --output "$LAB/dashboard.yaml" --yes
)
# end::dashboard-inputs[]

# The learner appends the two YAML entries shown in the dashboard lesson.
# tag::dashboard-review[]
(
set -euo pipefail
dotx compose validate "$LAB/dashboard.yaml" \
  --repository "$DOT_REPOSITORY"
dotx compose lock "$LAB/dashboard.yaml" --repository "$DOT_REPOSITORY"
dotx compose topology "$LAB/dashboard.yaml" \
  --repository "$DOT_REPOSITORY" --locked
printf 'Extended graph verified: three DOTs, two Edges.\n'
printf '%s\n' \
  'Declaration review complete.' \
  'Next: supply a lab password, then preview and apply.' \
  'Complete the query and native cleanup checks before leaving the lab.'
)
# end::dashboard-review[]

# tag::password[]
if read -r -s -p 'Choose a lab-only Grafana admin password: ' \
  HERO_GRAFANA_PASSWORD &&
  test -n "$HERO_GRAFANA_PASSWORD"; then
  printf '\n'
  export HERO_GRAFANA_PASSWORD
else
  unset HERO_GRAFANA_PASSWORD
  printf '\nNo password set. Repeat this prompt before applying.\n' >&2
  false
fi
# end::password[]

# tag::dashboard-run[]
if test -n "${DOTX_TUTORIAL_DOCKER_ID:-}" &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; then
  printf '%s\n' \
    'Previewing, then starting Node Exporter, Prometheus and Grafana;' \
    'pinned images may need downloading...'
  dotx compose apply "$LAB/dashboard.yaml" \
    --repository "$DOT_REPOSITORY" --locked --dry-run \
    --forward "prometheus/promql-query-api=$TUTORIAL_PORT" \
    --forward "grafana/monitoring-dashboard=$DASHBOARD_PORT" &&
  dotx compose apply "$LAB/dashboard.yaml" \
    --repository "$DOT_REPOSITORY" --locked \
    --forward "prometheus/promql-query-api=$TUTORIAL_PORT" \
    --forward "grafana/monitoring-dashboard=$DASHBOARD_PORT"
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::dashboard-run[]

# tag::dashboard-ready[]
(
set -euo pipefail
set -o pipefail
dashboard_ready=false
started=$SECONDS
next_notice=$SECONDS
printf 'Checking Grafana 13.3.0 health on port %s...\n' \
  "$DASHBOARD_PORT"
for ((attempt=0; attempt<90; attempt++)); do
  if curl -q --noproxy 127.0.0.1 --fail --silent --max-time 3 \
    "http://127.0.0.1:$DASHBOARD_PORT/api/health" |
    jq -e '.database == "ok" and .version == "13.3.0"' >/dev/null; then
    dashboard_ready=true
    break
  fi
  if ((SECONDS >= next_notice)); then
    printf 'Waiting for Grafana: attempt %s/90, %ss elapsed\n' \
      "$((attempt + 1))" "$((SECONDS - started))"
    next_notice=$((SECONDS + 5))
  fi
  sleep 1
done
if ! $dashboard_ready; then
  printf '%s\n' \
    'Grafana health check timed out. Inspect compose status, then run' \
    'the Lesson 4 cleanup block before retrying.' >&2
  exit 1
fi
printf 'Ready: Grafana 13.3.0 at http://127.0.0.1:%s/\n' \
  "$DASHBOARD_PORT"
)
# end::dashboard-ready[]

# tag::dashboard-query[]
(
set -euo pipefail
# curl reads credentials from a private file, not command-line arguments.
credentials="$(mktemp "$LAB/grafana.curl.XXXXXXXX")"
trap 'rm -f -- "$credentials"' EXIT
(umask 077; jq -nr '
  "user = " + ("admin:" + env.HERO_GRAFANA_PASSWORD | tojson)
' > "$credentials")
dashboard_queried=false
started=$SECONDS
next_notice=$SECONDS
printf 'Querying the Node Exporter scrape through Grafana...\n'
for ((attempt=0; attempt<90; attempt++)); do
  if ! response="$(curl -q --noproxy 127.0.0.1 --config "$credentials" --silent --max-time 5 \
    --write-out '\n%{http_code}' \
    --get --data-urlencode 'query=up{job="node-exporter"}' \
    "http://127.0.0.1:$DASHBOARD_PORT/api/datasources/proxy/uid/hero-prometheus/api/v1/query")"; then
    query_status='could not reach Grafana'
  elif [[ ! "${response##*$'\n'}" =~ ^[0-9]{3}$ ]]; then
    query_status='Grafana returned an invalid response'
  elif [[ "${response##*$'\n'}" != 200 ]]; then
    query_status="Grafana returned HTTP ${response##*$'\n'}"
    # Report a fixed hint without echoing paths, endpoints or response text.
    if hint="$(jq -er '
      [.message, .error] | map(strings) | join(" ") |
      if test("datasource.*not found|data source.*not found"; "i") then
        "check Prometheus datasource provisioning"
      elif test("no such host|connection refused|deadline exceeded"; "i") then
        "check connectivity from Grafana to Prometheus"
      elif test("origin not allowed"; "i") then
        "Grafana rejected the request origin"
      else empty end
    ' 2>/dev/null <<< "${response%$'\n'*}")"; then
      query_status+=" ($hint)"
    fi
  elif ! jq -e '.status == "success" and .data.resultType == "vector"' >/dev/null 2>&1 \
    <<< "${response%$'\n'*}"; then
    query_status='Grafana did not return a successful Prometheus result'
  elif jq -e 'any(.data.result[]?; .metric.job == "node-exporter" and .value[1] == "1")' \
    >/dev/null 2>&1 <<< "${response%$'\n'*}"; then
    dashboard_queried=true
    break
  else
    query_status='Prometheus returned no healthy Node Exporter sample'
  fi
  if ((SECONDS >= next_notice)); then
    printf 'Waiting for the Grafana query: attempt %s/90, %ss (%s)\n' \
      "$((attempt + 1))" "$((SECONDS - started))" "$query_status"
    next_notice=$((SECONDS + 5))
  fi
  sleep 1
done
if ! $dashboard_queried; then
  printf '%s\n' \
    "Grafana query timed out: $query_status." \
    'run the Lesson 4 cleanup block before retrying.' >&2
  exit 1
fi
printf 'Verified: Grafana queried the Node Exporter scrape (value 1).\n'
)
# end::dashboard-query[]

# tag::dashboard-stop[]
if test -n "${DOTX_TUTORIAL_DOCKER_ID:-}" &&
  current_docker_id="$(docker info --format '{{.ID}}')" &&
  test -n "$current_docker_id" &&
  test "$current_docker_id" = "$DOTX_TUTORIAL_DOCKER_ID"; then
  dotx compose destroy "$LAB/dashboard.yaml" \
    --repository "$DOT_REPOSITORY" &&
  unset HERO_GRAFANA_PASSWORD &&
  {
    if test -f "$LAB/grafana.curl"; then
      rm -- "$LAB/grafana.curl"
    fi
  } &&
  printf 'Destroy succeeded: keep the workspace files for reference.\n'
else
  printf '%s\n' \
    'Docker target is missing, changed or unreachable.' \
    'Restore the original Docker connection.' \
    'Do not replace its recorded ID.' >&2
  false
fi
# end::dashboard-stop[]
