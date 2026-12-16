import assert from 'node:assert/strict';
import {existsSync, readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const lifecycle = read('DOT-Docs/modules/dot-design/partials/anchors-and-composition-content.adoc');

test('maintainer guides reference available root Task commands', () => {
  const result = spawnSync('task', ['--list-all', '--json'], {
    cwd: new URL('../../', import.meta.url), encoding: 'utf8', timeout: 10000
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const tasks = new Set(JSON.parse(result.stdout).tasks.flatMap(({name, aliases}) => [name, ...(aliases ?? [])]));
  for (const page of ['contributor-guide.adoc', 'verification-and-examples.adoc']) {
    const source = read(`DOT-Docs/modules/dot-design/pages/${page}`);
    const inline = source.matchAll(/`task ([a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)+)`/g);
    const commands = source.matchAll(/^(?:[A-Z_]+=\S+ )?task ([a-z][a-z0-9:-]*)(?=\s|$)/gm);
    for (const [, task] of [...inline, ...commands]) {
      assert.ok(tasks.has(task), `${page} references unavailable root Task command ${task}`);
    }
  }
});

test('Overview names the three steps without linking their labels', () => {
  const overview = read('DOT-Docs/modules/dot-design/pages/index.adoc');
  const steps = overview.split('== Get started')[1].split('Need a prerequisite?')[0];
  assert.deepEqual([...steps.matchAll(/^\. ([^:]+):/gm)].map(match => match[1]),
    ['Quick Start', 'Run your first composition', 'Create a composition']);
  assert.doesNotMatch(steps, /xref:|link:|https?:/);
});

test('the first composition guide is reachable from all three entry points', () => {
  for (const path of ['nav.adoc', 'pages/index.adoc', 'pages/getting-started.adoc']) {
    assert.ok(read(`DOT-Docs/modules/dot-design/${path}`).includes(
      'xref:first-composition.adoc[Run your first composition]'), path);
  }
  const catalogue = read(
    'DOT-Repository/Compositions/node-exporter-prometheus-monitoring/README.md');
  assert.ok(catalogue.includes('/DOT-Design/next/dot-design/first-composition.html'));
});

test('the first composition commands describe the canonical graph and its cleanup', () => {
  const guide = read('DOT-Docs/modules/dot-design/pages/first-composition.adoc');
  const blocks = [...guide.matchAll(/^\[source,bash(?:,subs="\+attributes")?\]\n----\n([\s\S]*?)^----$/gm)]
    .map(([, body]) => body);
  assert.ok(blocks.length > 0);
  for (const block of blocks) {
    const result = spawnSync('bash', ['-n'], {input: block, encoding: 'utf8'});
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  }
  const commands = blocks.join('\n');
  const [, graph] = commands.match(/^GRAPH=([a-z][a-z0-9-]*)$/m);
  const definition = read(`DOT-Repository/Compositions/${graph}/composition.yaml`);
  const channel = definition.match(/^ +channels:\n *- name: (\S+)$/m)?.[1];
  const forward = 'prometheus/promql-query-api';
  assert.ok(channel, 'canonical graph names its metrics channel');
  assert.ok(!definition.includes('exposedConnectors:'), 'Connectors need no re-export list');
  assert.ok(guide.includes(`\`${channel}\``));
  assert.equal(commands.split(`--forward "${forward}=$PORT"`).length - 1, 2);
  assert.match(commands, /dotx compose validate "\$GRAPH" --locked &&\ndotx compose topology "\$GRAPH" --locked/);
  const preview = commands.indexOf('dotx compose apply "$GRAPH" --locked --dry-run');
  const apply = commands.lastIndexOf('dotx compose apply "$GRAPH" --locked');
  const cleanup = commands.indexOf('dotx compose destroy "$GRAPH"');
  const query = commands.indexOf('http://127.0.0.1:$PORT/api/v1/query');
  assert.ok(preview >= 0 && preview < cleanup && cleanup < apply && apply < query);
  assert.ok(commands.lastIndexOf('dotx compose destroy "$GRAPH"') > query);
  const cleanupGuidance = guide.split('== Save the cleanup command and check the port')[1]
    .split('== Apply and verify')[0].replace(/\s+/g, ' ');
  assert.match(cleanupGuidance, /If apply reports existing recorded state or a different recorded source snapshot, stop and leave that deployment in place/);
  assert.match(cleanupGuidance, /If your attempt left a state record or reported incomplete rollback, run the cleanup command/);
  assert.match(guide, /== Inspect and clean up\n\nRun these commands for the deployment you just created/);
  assert.ok(guide.includes('-p 127.0.0.1:19040:9090'));
  assert.ok(guide.includes('xref:getting-started.adoc[single-DOT quickstart]'));
  assert.ok(guide.includes('xref:dot-cli:installation.adoc#install-with-go['));
  assert.ok(!commands.includes('go install '), 'installation commands have one owner');
  assert.doesNotMatch(commands, /git clone|git checkout|cd DOT-Repository/);
  assert.match(guide, /REPOSITORY_VERSION/);
  assert.match(guide, /read access to DOT-Repository/);
  assert.match(commands, /jq -ser/);
  assert.match(commands, /Verified: Prometheus scraped Node Exporter/);
  const queryBlock = blocks.find(block => block.includes('/api/v1/query'));
  for (const [response, exitCode, output] of [
    ['', 4, ''],
    ['{"data":{"result":[]}}', 4, ''],
    ['{"data":{"result":[{"value":[1,"1"]}]}}', 0,
      '1\nVerified: Prometheus scraped Node Exporter.\n'],
  ]) {
    const result = spawnSync('bash', ['-c',
      `reply=$1\ncurl() { printf '%s' "$reply"; }\n${queryBlock}`, 'bash', response],
    {encoding: 'utf8'});
    assert.ifError(result.error);
    assert.equal(result.status, exitCode, result.stderr);
    assert.equal(result.stdout, output);
  }
  assert.match(commands, /up\{job="node-exporter"\} == 1/);
  assert.match(commands, /dotx tool check docker/);
  assert.doesNotMatch(commands, /gh |git submodule|docker compose/);
});

test('the introductory composition docs explain Connector selection on Channels', () => {
  const overview = read('DOT-Docs/modules/dot-design/pages/index.adoc');
  const reference = read('DOT-Docs/modules/dot-design/partials/anchors-and-composition-content.adoc');
  const vertex = JSON.parse(read('DOT-Repository/Schema/models/Vertex.schema.json'));
  assert.equal(Object.hasOwn(vertex.properties, 'connectors'), false);
  assert.match(overview, /making all of that DOT's Connectors available/);
  assert.doesNotMatch(reference, /connectors: \[(?:node-metrics|scrape-target)\]/);
  assert.match(reference, /Its Channel uses `fromConnector: node-metrics`/);
});

function recoveryArguments(text, tag) {
  const section = text.split(`// tag::${tag}[]\n`)[1]?.split(`// end::${tag}[]`)[0];
  assert.ok(section, `missing recovery example: ${tag}`);
  const command = section.match(/----\n([\s\S]*?)\n----/)[1].replaceAll(/\\\n\s*/g, ' ').trim();
  const words = command.split(/\s+/);
  assert.deepEqual(words.slice(0, 3), ['dotx', 'compose', 'upgrade']);
  return words.slice(1);
}

test('both recovery examples identify the original previous and target locks', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dot-docs-recovery-'));
  try {
    for (const mode of ['resume', 'rollback']) {
      const args = recoveryArguments(lifecycle, `upgrade-${mode}`);
      assert.equal(args[2], 'scenario-v2.yaml');
      for (const [flag, value] of [['--from', 'scenario-v1.yaml'],
        ['--from-lock', 'scenario-v1.lock.json'], ['--lock', 'scenario-v2.lock.json']]) {
        assert.equal(args[args.indexOf(flag) + 1], value, flag);
      }
      assert.ok(args.includes(`--${mode}`));
      assert.ok(!args.includes(`--${mode === 'resume' ? 'rollback' : 'resume'}`));
      // Deliberately absent documents stop execution before runtime access.
      // This checks the real command parser, not live recovery acceptance.
      const result = spawnSync('dotx', args, {cwd: directory, encoding: 'utf8', timeout: 10000});
      assert.ifError(result.error);
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /scenario-v[12]\.yaml/);
      assert.doesNotMatch(result.stderr, /unknown flag|requires --from|requires a target/);
      for (const missing of ['--from', '--from-lock', '--lock']) {
        const broken = [...args];
        broken.splice(broken.indexOf(missing), 2);
        const rejected = spawnSync('dotx', broken, {cwd: directory, encoding: 'utf8', timeout: 10000});
        assert.equal(rejected.status, 2, rejected.stderr);
        assert.match(rejected.stderr, /requires --from|requires a target/);
      }
      for (const applyOnly of [['--namespace', 'test-namespace'], ['--forward', 'api=18909']]) {
        const rejected = spawnSync('dotx', [...args, ...applyOnly],
          {cwd: directory, encoding: 'utf8', timeout: 10000});
        assert.equal(rejected.status, 2);
        assert.match(rejected.stderr, /runtime options are supported only by compose apply/);
      }
    }
  } finally { rmSync(directory, {recursive: true, force: true}); }
});

test('current external matrix selects the catalogue Loki release and chart, preserving historical evidence', () => {
  const source = read('DOT-Docs/modules/dot-design/pages/external-dot-examples.adoc');
  const current = source.split('== Recorded `0.2.0-rc.3` evidence')[0];
  const product = JSON.parse(read('DOT-Repository/DOTs/external/Loki/3.7.9/dot.json'));
  const chart = product.runtimes.flatMap(runtime => runtime.deployments)
    .find(deployment => deployment.manifest.type === 'HELM_CHART').manifest;
  assert.ok(current.includes(`\`${product.id}\``));
  assert.ok(current.includes(`\`${chart.version}\``));
  assert.ok(product.contracts.length > 0);
  const row = current.split(`| \`${product.id}\``)[1].split(/\n\| `[^`]+@/)[0];
  assert.match(row, /source-derived/);
  assert.doesNotMatch(row, /No fabricated Contract|no supported self-contained/);
  assert.ok(source.includes('== Recorded `0.2.0-rc.3` evidence'));
});

test('current handoff does not prescribe retired semantic-list matching', () => {
  for (const source of [lifecycle, read('DOT-Docs/modules/dot-design/pages/integration-handoff.adoc')]) {
    assert.doesNotMatch(source, /semantic\s+identifiers, selected interface/);
    assert.doesNotMatch(source, /semantic\s+identifiers,? their lists must intersect/);
    assert.doesNotMatch(source, /identifiers, their lists must intersect/);
  }
});

test('the handoff names the standards actually covered by its focused acceptance profile', () => {
  const profile = JSON.parse(read('DOT-Testing/acceptance/dot-anchors/v1/profile.json'));
  const evidence = read('DOT-Docs/modules/dot-design/pages/integration-handoff.adoc')
    .split('== Acceptance evidence')[1];
  assert.ok(evidence);
  for (const standard of profile.expected.contractStandards) assert.ok(evidence.includes(standard));
  assert.doesNotMatch(evidence, /all supported Contract standards/);
  assert.match(evidence, new RegExp(`one authored Edge carries ${profile.expected.wireCount} Channels`));
});


test('navigation gives each resource one sidebar entry and puts Requirements before Quick Start', () => {
  const modules = ['dot-design', 'dot-cli', 'dot-domain', 'dot-repository'];
  const resources = new Set();
  for (const module of modules) {
    const navigation = read(`DOT-Docs/modules/${module}/nav.adoc`);
    for (const [, target] of navigation.matchAll(/xref:([^[]+)\[/g)) {
      const normalized = target.includes(':') ? target : `${module}:${target}`;
      assert.ok(!resources.has(normalized), `repeated sidebar destination: ${normalized}`);
      resources.add(normalized);
    }
  }
  const navigation = read('DOT-Docs/modules/dot-design/nav.adoc');
  const start = [...navigation.matchAll(/xref:([^[]+)\[/g)].slice(0, 3);
  assert.deepEqual(start.map(match => match[1]), ['index.adoc', 'setup.adoc', 'quick-start.adoc']);
  assert.ok(!navigation.includes('dots-for-dummies.adoc#'), 'page sections belong in the in-page contents');
});

test('installation has one owner and preserves incoming CLI guide anchors', () => {
  const overview = read('DOT-Docs/modules/dot-cli/pages/index.adoc');
  const installation = read('DOT-Docs/modules/dot-cli/pages/installation.adoc');
  assert.ok(overview.includes('[#install-with-go]'));
  assert.ok(overview.includes('[[matching-catalogue-commit]]'));
  assert.ok(overview.includes('xref:installation.adoc#install-with-go['));
  assert.ok(!overview.includes('go install '));
  assert.equal((installation.match(/go install /g) ?? []).length, 1);
  assert.ok(installation.includes('CLI_VERSION=v{dot-cli-release-version}'));
  assert.ok(installation.includes('CLI_VERSION:-latest'));
});

test('the first composition reuses Quick Start and manages catalogue access', () => {
  const quick = read('DOT-Docs/modules/dot-design/pages/quick-start.adoc');
  const composition = read('DOT-Docs/modules/dot-design/pages/first-composition.adoc');
  assert.ok(quick.includes('xref:first-composition.adoc['));
  assert.match(quick, /^  CLI_VERSION=\{dot-cli-release-version\}$/m);
  assert.match(quick, /gh release download "v\$CLI_VERSION" --repo MARE-EU-Project\/DOT-CLI/);
  assert.match(quick, /sha256sum --ignore-missing --check SHA256SUMS/);
  assert.ok(composition.includes('{dot-cli-catalogue-ref}'));
  assert.ok(composition.includes('xref:dot-cli:composition-authoring.adoc['));
  assert.ok(!composition.includes('go install '));
  assert.ok(composition.includes('xref:quick-start.adoc['));
  assert.ok(!composition.includes('git clone '));
  assert.ok(composition.includes('dotx tool check docker'));
  assert.ok(composition.includes('GRAPH=node-exporter-prometheus-monitoring'));
});


test('guided entry pages use their explicit next step instead of sidebar-order pagination', () => {
  assert.ok(read('DOT-Docs/antora.yml').includes("page-pagination: '@'"));
  for (const page of ['quick-start', 'first-composition', 'dots-in-action', 'tutorial-first-dot']) {
    assert.ok(read(`DOT-Docs/modules/dot-design/pages/${page}.adoc`).includes(':page-pagination!:'), page);
  }
});

test('Quick Start installs only a successfully downloaded and verified binary', () => {
  const quick = read('DOT-Docs/modules/dot-design/pages/quick-start.adoc');
  const [, block] = quick.split('== Install\n')[1]
    .match(/\[source,bash,subs="\+attributes"\]\n----\n([\s\S]*?)\n----/);
  const stub = String.raw`
gh() {
  [[ "$TEST_DOWNLOAD" != unavailable ]] || return 7
  local destination filename=dotx-9.8.7-linux-amd64
  for destination do :; done
  printf '%s\n' '#!/bin/sh' 'echo dotx 9.8.7' > "$destination/$filename"
  (cd "$destination" && sha256sum "$filename" > SHA256SUMS)
  if [[ "$TEST_DOWNLOAD" == corrupt ]]; then
    printf 'bad bytes\n' >> "$destination/$filename"
  fi
}
`;
  for (const mode of ['unavailable', 'corrupt', 'valid']) {
    const home = mkdtempSync(join(tmpdir(), 'dotx-quick-start-'));
    try {
      const result = spawnSync('bash', ['-c', stub + block.replace('{dot-cli-release-version}', '9.8.7')], {
        env: {...process.env, HOME: home, TEST_DOWNLOAD: mode}, encoding: 'utf8', timeout: 5000
      });
      assert.ifError(result.error);
      assert.equal(result.status === 0, mode === 'valid', result.stdout + result.stderr);
      assert.equal(existsSync(join(home, '.local', 'bin', 'dotx')), mode === 'valid');
    } finally {
      rmSync(home, {recursive: true, force: true});
    }
  }
});

test('hands-on lessons verify saved variables before using the workspace', () => {
  const root = 'DOT-Docs/modules/dot-design';
  for (const lesson of ['first-dot', 'authoring', 'composition', 'dashboard']) {
    const page = read(`${root}/pages/tutorial-${lesson}.adoc`);
    const check = page.indexOf('include::partial$tutorial-session.adoc[]');
    const use = lesson === 'first-dot' ? 'tag=first-check' : '[source,bash';
    assert.ok(check >= 0 && check < page.indexOf(use), lesson);
  }
  const commands = read(`${root}/attachments/tutorial/commands.sh`);
  const resume = commands.split('# tag::resume[]')[1].split('# end::resume[]')[0];
  const setup = `
    LAB="$PWD" DOT_REPOSITORY="$PWD" DOT_BUNDLE="$PWD" PROMETHEUS_JSON="$PWD/dot.json"
    DOT_NAME=lab XDG_CACHE_HOME="$PWD" DOTX_HTTP_PORT=18909 TUTORIAL_PORT=19041 DASHBOARD_PORT=13000
    DOTX_TUTORIAL_DOCKER_ID="" DOTX_TUTORIAL_CLI=/bin/true
    DOTX_TUTORIAL_CLI_SHA256="$(sha256sum /bin/true | cut -d ' ' -f 1)"
    dotx() { echo checked; }
    if [[ -n "$1" ]]; then unset "$1"; fi
  `;
  for (const missing of ['', 'LAB', 'DOT_REPOSITORY', 'DOT_BUNDLE', 'PROMETHEUS_JSON',
    'DOT_NAME', 'XDG_CACHE_HOME', 'DOTX_HTTP_PORT', 'TUTORIAL_PORT', 'DASHBOARD_PORT',
    'DOTX_TUTORIAL_DOCKER_ID', 'DOTX_TUTORIAL_CLI', 'DOTX_TUTORIAL_CLI_SHA256']) {
    const result = spawnSync('bash', ['-uc', setup + resume, 'resume', missing], {encoding: 'utf8'});
    assert.equal(result.status, missing ? 1 : 0, missing || result.stderr);
    if (missing) {
      assert.match(result.stderr, /session\.bash/);
      assert.doesNotMatch(result.stdout, /checked/);
    } else assert.match(result.stdout, /Resumed existing workspace/);
  }
});
