import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {a4Diagram, a4Projection, completeDiagram, diagramModels, mermaidType, assertRenderedMembers, refreshDiagramMembers, dotExample, exampleBlock, modelInventory, root, updateReadme} from './domain-reference.mjs';
import {fieldsFor} from './model-reference.mjs';

test('domain generation refreshes exports before testing their current hashes', () => {
  const taskfile = readFileSync(resolve(root, 'DOT-Docs/Taskfile.yaml'), 'utf8');
  const task = taskfile.split('  domain:generate:')[1].split('  domain:check:')[0];
  assert.ok(task.indexOf('node DOT-Docs/scripts/domain-reference.mjs') < task.indexOf('node DOT-Docs/scripts/render-domain-reference.mjs'));
  assert.ok(task.indexOf('node DOT-Docs/scripts/render-domain-reference.mjs') < task.indexOf('node --test DOT-Docs/scripts/test-domain-reference.mjs'));
});

test('complete Mermaid covers exactly every exported public model, including enums and inheritance', () => {
  const diagram = completeDiagram();
  assert.deepEqual([...diagram.matchAll(/^\s+class (\w+)/gm)].map(match => match[1]).sort(), modelInventory());
  for (const type of ['DockerImage', 'DockerCompose', 'KubernetesManifest', 'HelmChart', 'Vagrantfile', 'WebAssemblyModule'])
    assert.ok(diagram.includes(`Manifest <|-- ${type}`), type);
  for (const fragment of ['Dot "1" ..> "1..*" Skill', 'Vertex ..> Dot : dotId / source',
    'ConnectorBinding ..> Connector : connectorId', 'Connector ..> Contract : contractId / selector']) assert.ok(diagram.includes(fragment), fragment);
  assert.equal(completeDiagram(), diagram, 'generation is deterministic');
  assert.ok(!diagram.includes('UniqueElementsValidator'), 'implementation helpers are not portable models');
  assert.ok(!diagram.includes('ContractPayload'), 'the former Java name has no duplicate alias');
  for (const [owner, field] of [['Contract', 'payload'], ['DockerCompose', 'payload'],
    ['KubernetesManifest', 'payload'], ['Vagrantfile', 'payload'], ['HelmValues', 'payload'],
    ['EnvFile', 'payload'], ['ConfigFile', 'payload']])
    assert.match(diagram, new RegExp(`${owner} .*\\*-- .*Payload : ${field}$`, 'm'), `${owner}.${field}`);
});

test('the A4 core plus supporting inventory contains every type exactly once without inventing classes', () => {
  const {core, extra} = a4Projection();
  const all = [...core, ...[...extra.values()].flat()];
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(all.sort(), modelInventory());
  assert.ok(a4Diagram().includes('direction LR'));
});

test('README matches generated Mermaid and exact canonical example, with fail-closed markers', () => {
  const readme = readFileSync(resolve(root, 'DOT-Domain/README.md'), 'utf8');
  assert.equal(updateReadme(readme, completeDiagram(), exampleBlock()), readme);
  assert.throws(() => updateReadme(readme.replace('<!-- BEGIN COMPLETE DOMAIN DIAGRAM -->', ''), '', ''), /exactly one/);
  assert.throws(() => updateReadme(readme + '\n<!-- BEGIN GENERATED DOT EXAMPLE -->', '', ''), /exactly one/);
  assert.ok(updateReadme(readme, completeDiagram(), '$& $1').includes('$& $1'),
    'canonical payloads must not be interpreted as replacement templates');
  const block = readme.split('<!-- BEGIN GENERATED DOT EXAMPLE -->')[1].split('<!-- END GENERATED DOT EXAMPLE -->')[0];
  const example = JSON.parse(block.match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.deepEqual(example, dotExample());
  assert.equal(example.runtimes.length, 1);
  assert.equal(example.runtimes[0].deployments.length, 1);
  assert.equal(example.contracts[0].id, example.connectors[0].contractId);
  assert.equal(Object.hasOwn(example.connectors[0], 'semanticTypes'), false,
    'the introductory API example must not imply ontology semantics through documentation links');
  assert.equal(example.runtimes[0].deployments[0].services[0].connectorBindings.length, 1);
});

test('export guard works without private submodules and rejects changed Mermaid or PDF/SVG outputs', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'dot-domain-exports-'));
  try {
    const receiptPath = 'DOT-Docs/modules/dot-domain/attachments/domain-reference.render.json';
    const receipt = JSON.parse(readFileSync(resolve(root, receiptPath), 'utf8'));
    for (const path of [receiptPath, ...Object.keys(receipt.inputs), ...Object.keys(receipt.outputs)]) {
      const target = join(temporary, path);
      cpSync(resolve(root, path), target, {recursive: true});
    }
    const command = [join(temporary, 'DOT-Docs/scripts/render-domain-reference.mjs'), '--check'];
    execFileSync(process.execPath, command, {stdio: 'pipe'});
    for (const path of ['DOT-Docs/modules/dot-design/attachments/diagrams/domain-a4.mmd',
      'DOT-Docs/modules/dot-domain/attachments/dot-domain-a4.pdf',
      'DOT-Docs/modules/dot-domain/attachments/dot-domain-reference.pdf',
      'DOT-Docs/modules/dot-design/images/diagrams/domain-a4.svg']) {
      writeFileSync(join(temporary, path), 'changed');
      assert.throws(() => execFileSync(process.execPath, command, {stdio: 'pipe'}), /Command failed/);
      cpSync(resolve(root, path), join(temporary, path));
    }
  } finally {
    rmSync(temporary, {recursive: true, force: true});
  }
});

test('the exact README JSON passes full offline dotx bundle validation without deployment', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'dot-domain-readme-'));
  try {
    const readme = readFileSync(resolve(root, 'DOT-Domain/README.md'), 'utf8');
    const block = readme.split('<!-- BEGIN GENERATED DOT EXAMPLE -->')[1].split('<!-- END GENERATED DOT EXAMPLE -->')[0];
    writeFileSync(join(temporary, 'dot.json'), block.match(/```json\n([\s\S]*?)\n```/)[1]);
    const definition = JSON.parse(readFileSync(join(temporary, 'dot.json')));
    const cache = join(temporary, 'cache/dotx/contracts/sha256');
    mkdirSync(cache, {recursive: true});
    cpSync(resolve(root, 'DOT-Testing/conformance/contracts/catalogue-fixtures/external/Prometheus-DOT/contracts/upstream/openapi.yaml'),
      join(cache, definition.contracts[0].payload.sha256));
    // Explicit test-only preparation uses frozen, hash-checked payload oracles.
    // The validator itself must never discover these files or fetch offline.
    execFileSync('python3', ['-c',
      'import json,sys; from fixture_cache import seed_definition; seed_definition(json.load(open(sys.argv[1])), sys.argv[2])',
      join(temporary, 'dot.json'), join(temporary, 'cache')], {
      env: {...process.env, PYTHONPATH: resolve(root, 'DOT-Testing/conformance/payloads')},
      stdio: 'pipe', timeout: 10000});
    const result = execFileSync('dotx', ['validate', join(temporary, 'dot.json'), '--offline', '--schema',
      resolve(root, 'DOT-Repository/Schema/schema.json')], {encoding: 'utf8', timeout: 20000,
      env: {...process.env, XDG_CACHE_HOME: join(temporary, 'cache')}});
    assert.match(result, /Valid DOT JSON/);
  } finally {
    rmSync(temporary, {recursive: true, force: true});
  }
});

test('complete Mermaid contains every declared Java field and enum value with its exact type', () => {
  const diagram = completeDiagram();
  const models = diagramModels();
  for (const name of modelInventory()) {
    const model = models.get(name);
    const body = diagram.match(new RegExp(`^    class ${name} \\{\\n([\\s\\S]*?)^    \\}`, 'm'))?.[1];
    assert.notEqual(body, undefined, `missing class body: ${name}`);
    const displayed = body.split('\n').map(line => line.trim()).filter(Boolean);
    for (const {visibility, name: field, type} of model.fields)
      assert.ok(displayed.includes(`${visibility}${mermaidType(type)} ${field}`), `${name}.${field}`);
    for (const value of model.values) assert.ok(displayed.includes(value), `${name}.${value}`);
    assert.equal(displayed.filter(line => /^[+~#-]/.test(line)).length, model.fields.length, `field inventory: ${name}`);
  }
  assert.match(diagram, /-Map~String, Object~ message/);
  assert.doesNotMatch(diagram, /-List~String~ connectors/);
  assert.match(diagram, /#ManifestType type/);
});

test('every serialized schema property has a declared or inherited field in the Mermaid model', () => {
  const models = diagramModels();
  const parents = new Map([...completeDiagram().matchAll(/^  (\w+) <\|-- (\w+)$/gm)].map(([, parent, child]) => [child, parent]));
  for (const name of modelInventory()) {
    const path = name === 'Dot' ? 'schema.json' : name === 'Composition' ? 'composition-v1.schema.json' : `models/${name}.schema.json`;
    const schema = JSON.parse(readFileSync(resolve(root, 'DOT-Repository/Schema', path), 'utf8'));
    const fields = new Set();
    for (let current = name; current; current = parents.get(current))
      for (const field of models.get(current).fields) fields.add(field.name);
    for (const key of Object.keys(fieldsFor(schema).properties)) {
      // Jackson explicitly serializes JSONExpectation.expectedValue as equals.
      const field = name === 'JSONExpectation' && key === 'equals' ? 'expectedValue' : key;
      assert.ok(fields.has(field), `schema property absent from diagram: ${name}.${key}`);
    }
    if (schema.enum) assert.equal(models.get(name).values.length, schema.enum.length, `enum inventory: ${name}`);
  }
});

test('focus diagrams cannot retain incomplete or stale class attribute lists', () => {
  const sample = 'classDiagram\n  class Vertex {\n    String name\n  }\n  Vertex ..> Dot : references\n';
  const updated = refreshDiagramMembers(sample);
  assert.doesNotMatch(updated, /-List~String~ connectors/);
  assert.match(updated, /-DeploymentInputs deploymentInputs/);
  assert.equal(refreshDiagramMembers(updated), updated, 'refresh is idempotent');
  assert.ok(updated.includes('Vertex ..> Dot : references'), 'layout relationships remain intact');
  assert.throws(() => refreshDiagramMembers('classDiagram\n  class External\n'), /Unknown model class/);
});


test('nested generic types and malformed SVG labels cannot silently lose fields', () => {
  assert.equal(mermaidType('List<Map<String, Object>>'), 'List~Map&lt;String, Object&gt;~');
  const model = {name: 'GRPCProbe', fields: [{visibility: '-', type: 'List<Map<String, Object>>', name: 'requests'}], values: []};
  const correct = {GRPCProbe: ['GRPCProbe', '-List<Map<String, Object>> requests']};
  assert.doesNotThrow(() => assertRenderedMembers([model], correct));
  for (const invalid of [{}, {GRPCProbe: ['GRPCProbe']}, {GRPCProbe: ['-List<Map>String, Object<> requests']},
    {GRPCProbe: [...correct.GRPCProbe, '-String extra']}])
    assert.throws(() => assertRenderedMembers([model], invalid), /missing|malformed|count differs/);
  assert.throws(() => assertRenderedMembers([{name:'Role', fields:[], values:['PROVIDES']}], {Role:['Role']}), /enum value missing/);
});
