import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {root} from './domain-reference.mjs';
import {chapters, constraints, dereference, fieldsFor, generateReference, loadReference, manifestPath,
  notes, pagePath, referenceHTML, relationships, renderChapter, sourceRefs, typeLabel, validateNotes, verifyPublicReference, verifyPublishedReference} from './model-reference.mjs';

const publicTypes = [...readFileSync(resolve(root, 'DOT-Docs/modules/dot-design/attachments/diagrams/domain-complete.mmd'), 'utf8')
  .matchAll(/^\s+class (\w+)/gm)].map(match => match[1]).sort();

test('every public type has reviewed intent and guidance, without a duplicate model definition', () => {
  validateNotes(publicTypes);
  assert.equal(Object.keys(notes).length, publicTypes.length);
  assert.throws(() => validateNotes(['Missing']), /Every exported/);
  assert.throws(() => validateNotes(['Example'], {Example: {purpose: 'Example', guidance: ''}}), /purpose\/guidance/);
  assert.throws(() => validateNotes(['Example'], {Example: {purpose: 'Example', guidance: 'Reviewed', required: ['id']}}), /must not define model structure/);
});

test('schema projection preserves conjunctive discriminator constraints without requiring alternative fields', () => {
  const document = {anyOf: [
    {allOf: [{title: 'First', properties: {type: {enum: ['FIRST', 'SECOND']}, payload: {type: 'string'}}, required: ['type', 'payload']},
      {properties: {type: {const: 'FIRST'}}, required: ['type']}]},
    {title: 'Second', properties: {type: {const: 'SECOND'}, chart: {type: 'string'}}, required: ['type', 'chart']},
  ]};
  const result = fieldsFor(document);
  assert.deepEqual(Object.keys(result.properties), ['type']);
  assert.deepEqual(result.required, ['type']);
  assert.deepEqual(result.variants, ['First', 'Second']);
  assert.match(constraints(document.anyOf[0].allOf[1].properties.type, document), /FIRST/);
  assert.match(constraints({enum: ['OpenAPI', 'AsyncAPI']}, {}), /OpenAPI/);
  assert.equal(constraints({enum: ['OpenAPI', 'AsyncAPI'], minLength: 1}, {}, {includeEnum: false}), 'minimum length: 1');
  assert.match(constraints({minimum: 1, maximum: 2, uniqueItems: true, pattern: 'x', not: {}}, {}), /minimum: 1/);
});

test('reference projection handles escaped pointers, maps, reference views and unresolvable references', () => {
  const document = {$defs: {'a/b~c': {type: 'string'}, Skill: {title: 'Skill', type: 'object', properties: {id: {type: 'string'}}}}};
  assert.equal(dereference({$ref: '#/$defs/a~1b~0c'}, document).type, 'string');
  assert.equal(typeLabel({type: 'array', items: {$ref: '#/$defs/Skill'}}, document, ['Skill']), 'array of Skill (ID reference)');
  assert.equal(typeLabel({type: 'object', additionalProperties: {type: 'string'}}, {}, []), 'map of string');
  assert.equal(typeLabel({anyOf: [{type: 'string'}, {type: 'null'}]}, {}, []), 'string or null');
  assert.throws(() => dereference({$ref: '#/$defs/absent'}, document), /Unresolved/);
  assert.throws(() => dereference({$ref: 'https://example.invalid/schema.json'}, document), /must not fetch/);
});

test('schema enumerations do not imply every owner accepts every format', () => {
  const declaration = constraints({enum: ['YAML', 'JSON', 'PROTOBUF']}, {});
  assert.match(declaration, /schema enum:/);
  assert.doesNotMatch(declaration, /allowed:/);
  for (const owner of ['DockerCompose', 'KubernetesManifest', 'HelmValues']) {
    assert.match(notes[owner].fields.format, /YAML or JSON/);
    assert.match(notes[owner].fields.format, /owner validation/);
  }
});

test('introductory configuration-field references exist in the generated model',
  {skip: !existsSync(resolve(root, 'DOT-Repository/Schema/models/ConfigFile.schema.json'))}, () => {
    const schema = JSON.parse(readFileSync(resolve(root, 'DOT-Repository/Schema/models/ConfigFile.schema.json'), 'utf8'));
    const introduction = readFileSync(resolve(root, 'DOT-Docs/modules/dot-domain/pages/model-reference.adoc'), 'utf8');
    const fields = [...introduction.matchAll(/ConfigFile\.(\w+)/g)].map(match => match[1]);
    assert.ok(fields.length);
    for (const field of fields) assert.ok(Object.hasOwn(schema.properties, field), `unknown ConfigFile.${field}`);
  });

test('all generated chapter entries have source links, field tables and examples and are reachable in navigation', () => {
  const entries = [];
  const navigation = readFileSync(resolve(root, 'DOT-Docs/modules/dot-domain/nav.adoc'), 'utf8');
  for (const [key] of chapters) {
    const chapter = readFileSync(resolve(root, pagePath(key)), 'utf8');
    assert.ok(navigation.includes(`xref:model-${key}.adoc`), key);
    entries.push(...[...chapter.matchAll(/^\[#model-(\w+)\]$/gm)].map(match => match[1]));
    for (const section of chapter.split(/^\[#model-\w+\]$/m).slice(1)) {
      assert.match(section, /\[Java authority\]/);
      assert.match(section, /\[Generated JSON Schema\]/);
      assert.match(section, /\[source,json\]/);
      assert.match(section, /Base presence|JSON representation/);
    }
  }
  assert.deepEqual(entries.sort(), publicTypes);
  assert.equal(new Set(entries).size, entries.length);
});

test('public verification works without catalogue access and rejects changed prose, sources and missing entries', () => {
  const receipt = verifyPublicReference();
  const temporary = mkdtempSync(join(tmpdir(), 'dot-model-reference-'));
  try {
    for (const path of [manifestPath, 'DOT-Docs/antora.yml', ...Object.keys(receipt.publicInputs), ...Object.keys(receipt.outputs),
      'DOT-Docs/modules/dot-design/attachments/diagrams/domain-complete.mmd']) {
      mkdirSync(dirname(join(temporary, path)), {recursive: true});
      copyFileSync(resolve(root, path), join(temporary, path));
    }
    assert.equal(existsSync(join(temporary, 'DOT-Repository')), false);
    if (receipt.sourceRefs.catalogue !== 'main') {
      execFileSync('git', ['init', '-q', temporary]);
      execFileSync('git', ['update-index', '--add', '--cacheinfo',
        `160000,${receipt.sourceRefs.catalogue},DOT-Repository`], {cwd: temporary});
    }
    verifyPublicReference(temporary);
    for (const section of ['publicInputs', 'outputs']) {
      const incomplete = structuredClone(receipt);
      delete incomplete[section][Object.keys(incomplete[section])[0]];
      writeFileSync(join(temporary, manifestPath), JSON.stringify(incomplete));
      assert.throws(() => verifyPublicReference(temporary), /inventory/);
      copyFileSync(resolve(root, manifestPath), join(temporary, manifestPath));
    }
    for (const path of [pagePath('identity'), 'DOT-Docs/scripts/model-notes-interfaces.mjs']) {
      writeFileSync(join(temporary, path), 'changed');
      assert.throws(() => verifyPublicReference(temporary), /Stale or modified/);
      copyFileSync(resolve(root, path), join(temporary, path));
    }
    rmSync(join(temporary, pagePath('interfaces')));
    assert.throws(() => verifyPublicReference(temporary));
  } finally { rmSync(temporary, {recursive: true, force: true}); }
});

test('complete source check preserves generated output and every projected field is explained',
  {skip: !existsSync(resolve(root, 'DOT-Repository/Schema/schema.json'))}, () => {
    const reference = loadReference();
    assert.equal(reference.models.length, publicTypes.length);
    for (const model of reference.models.filter(model => model.enum)) {
      assert.ok(model.enum.length, model.name);
      assert.doesNotMatch(model.constraints, /schema enum:/, model.name);
    }
    for (const model of reference.models) {
      assert.ok(model.fields.every(field => field.meaning.trim() && field.type.trim()), model.name);
      for (const field of model.fields) {
        if (notes[model.name].fields?.[field.name])
          assert.equal(field.meaning, notes[model.name].fields[field.name], `${model.name}.${field.name}`);
      }
      assert.notEqual(model.example, undefined, model.name);
    }
    assert.equal(reference.models.find(model => model.name === 'Contract').example.version, '3.1.0');
    const fieldType = (name, field) => reference.models.find(model => model.name === name).fields.find(value => value.name === field).type;
    assert.equal(fieldType('Dot', 'skills'), 'array of Skill (ID reference)');
    assert.equal(fieldType('Service', 'contracts'), 'array of Contract (ID reference)');
    assert.equal(fieldType('Dot', 'contracts'), 'array of (Contract (ID reference) or Contract)');
    for (const owner of ['Contract', 'DockerCompose', 'KubernetesManifest', 'Vagrantfile', 'HelmValues', 'EnvFile'])
      assert.equal(fieldType(owner, 'payload'), 'Payload', `${owner}.payload`);
    assert.equal(fieldType('ConfigFile', 'payload'), 'Payload');
    const payload = reference.models.find(model => model.name === 'ConfigFile').fields.find(field => field.name === 'payload');
    assert.equal(payload.required, false);
    assert.equal(reference.models.some(model => model.name === 'ContractPayload'), false);
    for (const name of ['Payload', 'DockerCompose', 'KubernetesManifest', 'Vagrantfile', 'HelmValues', 'ConfigFile'])
      assert.equal(reference.models.find(model => model.name === name).canonical, true, name);
    assert.equal(reference.models.find(model => model.name === 'EnvFile').canonical, false,
      'the catalogue has no EnvFile declaration; its example is structural, not runnable');
    assert.equal(reference.models.find(model => model.name === 'Connector').fields.some(field => field.name === 'semanticTypes'), false);
    generateReference(root, true);
  });

test('PDF rendering escapes narrative/example text and keeps reference relationships distinct from containment', () => {
  const model = {name: 'Dot', group: 'identity', purpose: '<script>unsafe</script>', guidance: 'A & B',
    fields: [], scalarType: 'string', example: '<img src=x>', sourcePath: 'Dot.java', schemaPath: 'Schema/Dot.json',
    variants: [], relationships: relationships('  Dot ..> Skill : id\n  Dot *-- Connector : connectors\n')};
  const catalogue = 'a'.repeat(40);
  const reference = {version: '0.5.0', sourceRefs: {design: 'refs/tags/0.5.0', catalogue}, models: [model]};
  const html = referenceHTML(reference);
  assert.ok(html.includes('/DOT-Design/blob/refs/tags/0.5.0/Dot.java'));
  assert.ok(html.includes(`/DOT-Repository/blob/${catalogue}/Schema/Dot.json`));
  const chapter = renderChapter(reference, 'identity');
  assert.ok(chapter.includes('/DOT-Design/blob/refs/tags/0.5.0/Dot.java'));
  assert.ok(chapter.includes(`/DOT-Repository/blob/${catalogue}/Schema/Dot.json`));
  assert.ok(!html.includes('<script>unsafe</script>'));
  assert.ok(html.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x&gt;'));
  assert.ok(html.includes('ID/name reference'));
  assert.ok(html.includes('containment'));
});

test('release links use the staged catalogue gitlink without needing its checkout', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'dot-model-release-'));
  const catalogue = 'b'.repeat(40);
  try {
    mkdirSync(join(temporary, 'DOT-Docs'));
    const descriptor = join(temporary, 'DOT-Docs/antora.yml');
    writeFileSync(descriptor, 'version: next\n');
    assert.deepEqual(sourceRefs(temporary, '0.5.0'), {design: 'main', catalogue: 'main'});
    execFileSync('git', ['init', '-q', temporary]);
    execFileSync('git', ['update-index', '--add', '--cacheinfo', `160000,${catalogue},DOT-Repository`], {cwd: temporary});
    writeFileSync(descriptor, 'version: 0.5.0\n');
    assert.deepEqual(sourceRefs(temporary, '0.5.0'), {design: 'refs/tags/0.5.0', catalogue});
    assert.throws(() => sourceRefs(temporary, '0.5.1'), /exact stable component version/);
  } finally { rmSync(temporary, {recursive: true, force: true}); }
});

test('publication verification rejects missing model sections, menu links and replaced PDF downloads', () => {
  const temporary = mkdtempSync(join(tmpdir(), 'dot-model-site-'));
  const base = join(temporary, 'DOT-Design/next/dot-domain');
  const receipt = JSON.parse(readFileSync(resolve(root, manifestPath), 'utf8'));
  try {
    mkdirSync(join(base, '_attachments'), {recursive: true});
    const chapterLinks = chapters.map(([key]) => `<a href="model-${key}.html">Chapter</a>`).join('');
    const overview = `<a href="model-reference.html">Reference</a>${chapterLinks}`;
    writeFileSync(join(base, 'index.html'), overview);
    writeFileSync(join(base, 'model-reference.html'), `${chapterLinks}<a href="_attachments/dot-domain-a4.pdf">Overview</a><a href="_attachments/dot-domain-reference.pdf">Reference</a>`);
    for (const [key] of chapters) {
      const source = readFileSync(resolve(root, pagePath(key)), 'utf8');
      writeFileSync(join(base, `model-${key}.html`), [...source.matchAll(/^\[#model-(\w+)\]$/gm)]
        .map(match => `<h2 id="model-${match[1]}">${match[1]}</h2>`).join(''));
    }
    for (const filename of ['dot-domain-a4.pdf', 'dot-domain-reference.pdf'])
      copyFileSync(resolve(root, 'DOT-Docs/modules/dot-domain/attachments', filename), join(base, '_attachments', filename));
    assert.equal(verifyPublishedReference(temporary, 'next'), receipt.models.length);
    writeFileSync(join(base, 'index.html'), '<h1>No navigation</h1>');
    assert.throws(() => verifyPublishedReference(temporary, 'next'), /navigation/);
    writeFileSync(join(base, 'index.html'), overview);
    const identityHtml = readFileSync(join(base, 'model-identity.html'), 'utf8');
    writeFileSync(join(base, 'model-identity.html'), '<h1>No model entries</h1>');
    assert.throws(() => verifyPublishedReference(temporary, 'next'), /model section/);
    assert.throws(() => verifyPublishedReference(temporary, '../next'), /component version/);
    writeFileSync(join(base, 'model-identity.html'), identityHtml);
    writeFileSync(join(base, '_attachments/dot-domain-reference.pdf'), 'different');
    assert.throws(() => verifyPublishedReference(temporary, 'next'), /reviewed artifact/);
  } finally { rmSync(temporary, {recursive: true, force: true}); }
});
