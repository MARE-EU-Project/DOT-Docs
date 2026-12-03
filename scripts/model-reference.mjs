// Documentation projection only. Java-derived schemas supply shapes; the
// existing Java compatibility corpus supplies examples, never a second model.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {completeDiagram, dotExample, modelInventory, root} from './domain-reference.mjs';
import {notes as interfaces} from './model-notes-interfaces.mjs';
import {notes as runtime} from './model-notes-runtime.mjs';
import {notes as composition} from './model-notes-composition.mjs';

export const chapters = [
  ['identity', 'Identity and capabilities'], ['interfaces', 'Contracts and Connectors'],
  ['deployment', 'Runtimes, deployment and configuration'],
  ['composition', 'Connecting the DOTs: Composition Model Reference'], ['probes', 'Probes and assertions'],
];
export const pagePath = key => `DOT-Docs/modules/dot-domain/pages/model-${key}.adoc`;
export const manifestPath = 'DOT-Docs/modules/dot-domain/attachments/model-reference.manifest.json';
export const notes = {...interfaces, ...runtime, ...composition};
const corpusPath = 'DOT-Domain/src/test/resources/model-compatibility.json';
const javaRoot = 'DOT-Domain/src/main/java/eu/mare6g/dot';
const readJSON = path => JSON.parse(readFileSync(path, 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = (repositoryRoot, path) => sha256(readFileSync(resolve(repositoryRoot, path)));
const publicInputs = ['DOT-Docs/scripts/model-reference.mjs', 'DOT-Docs/scripts/model-notes-interfaces.mjs',
  'DOT-Docs/scripts/model-notes-runtime.mjs', 'DOT-Docs/scripts/model-notes-composition.mjs',
  'DOT-Docs/scripts/domain-reference.mjs', corpusPath,
  'DOT-Docs/modules/ROOT/attachments/dot-domain.class-diagram.puml',
  'DOT-Docs/modules/dot-design/attachments/diagrams/domain-complete.mmd', 'VERSION'];
const escapeHTML = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const cell = value => String(value).replaceAll('|', '&#124;').replaceAll('\n', ' ');
const linkRoot = 'https://github.com/MARE-EU-Project';
const descriptorPath = 'DOT-Docs/antora.yml';

export function sourceRefs(repositoryRoot, version) {
  const componentVersion = readFileSync(resolve(repositoryRoot, descriptorPath), 'utf8')
    .match(/^version: (\S+)$/m)?.[1];
  if (componentVersion === 'next') return {design: 'main', catalogue: 'main'};
  if (componentVersion !== version || !/^\d+\.\d+\.\d+$/.test(version))
    throw new Error('Model reference requires Next or the exact stable component version.');
  const catalogue = execFileSync('git', ['rev-parse', '--verify', ':DOT-Repository'],
    {cwd: repositoryRoot, encoding: 'utf8'}).trim();
  if (!/^[a-f0-9]{40}$/.test(catalogue)) throw new Error('Expected the release catalogue commit.');
  return {design: `refs/tags/${version}`, catalogue};
}

function sourceLinks(reference, model) {
  const {design, catalogue} = reference.sourceRefs;
  return {
    java: `${linkRoot}/DOT-Design/blob/${design}/${model.sourcePath}`,
    schema: `${linkRoot}/DOT-Repository/blob/${catalogue}/${model.schemaPath.replace('DOT-Repository/', '')}`,
  };
}

export function validateNotes(inventory, documentation = notes) {
  if (JSON.stringify(Object.keys(documentation).sort()) !== JSON.stringify([...inventory].sort()))
    throw new Error('Every exported public model needs exactly one reviewed documentation note; remove orphan notes.');
  for (const [name, note] of Object.entries(documentation)) {
    if (!note.purpose?.trim() || !note.guidance?.trim()) throw new Error(`Missing purpose/guidance: ${name}`);
    if (Object.keys(note).some(key => !['purpose', 'guidance', 'fields'].includes(key)))
      throw new Error(`Documentation notes must not define model structure: ${name}`);
  }
}

export function groupFor(name) {
  if (Object.hasOwn(interfaces, name)) return ['Dot', 'Skill', 'Metadata', 'Version'].includes(name) ? 'identity' : 'interfaces';
  if (Object.hasOwn(runtime, name)) return 'deployment';
  if (Object.hasOwn(composition, name)) return /Probe|ResponseMatch|GraphQLTransport|GraphQLOperation|AsyncAPIProtocol|JSONExpectation/.test(name) ? 'probes' : 'composition';
  throw new Error(`No documentation family for ${name}`);
}

export function dereference(schema, document, seen = new Set()) {
  if (!schema || typeof schema !== 'object') return {};
  if (!schema.$ref) return schema;
  if (!schema.$ref.startsWith('#/')) throw new Error(`Documentation must not fetch schema references: ${schema.$ref}`);
  if (seen.has(schema.$ref)) return {...schema, $ref: undefined};
  const next = new Set(seen).add(schema.$ref);
  const target = schema.$ref.slice(2).split('/').reduce((value, key) => value?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], document);
  if (!target) throw new Error(`Unresolved generated schema reference: ${schema.$ref}`);
  return {...dereference(target, document, next), ...Object.fromEntries(Object.entries(schema).filter(([key]) => key !== '$ref'))};
}

// Flatten conjunctions only. Alternatives keep their conditional meaning.
export function shape(schema, document) {
  const resolved = dereference(schema, document);
  let result = {...resolved, properties: {...resolved.properties}, required: [...(resolved.required ?? [])]};
  for (const branch of resolved.allOf ?? []) {
    const part = shape(branch, document);
    const properties = {...result.properties};
    for (const [key, value] of Object.entries(part.properties))
      properties[key] = properties[key] ? {allOf: [properties[key], value]} : value;
    result = {...result, ...part, properties, required: [...new Set([...result.required, ...part.required])]};
  }
  delete result.allOf;
  return result;
}

export function fieldsFor(document) {
  const top = shape(document, document);
  if (Object.keys(top.properties).length) return top;
  const alternatives = (top.anyOf ?? top.oneOf ?? []).map(branch => shape(branch, document));
  if (!alternatives.length || alternatives.some(branch => !Object.keys(branch.properties).length)) return top;
  const common = Object.keys(alternatives[0].properties).filter(key => alternatives.every(branch => Object.hasOwn(branch.properties, key)));
  return {...top, properties: Object.fromEntries(common.map(key => [key, {anyOf: alternatives.map(branch => branch.properties[key])}])),
    required: common.filter(key => alternatives.every(branch => branch.required.includes(key))),
    variants: [...new Set(alternatives.map(branch => branch.title).filter(Boolean))]};
}

export function description(schema, document) {
  const node = shape(schema, document);
  return node.description ?? '';
}

export function typeLabel(schema, document, inventory, seen = new Set(), hint = '') {
  const node = shape(schema, document);
  if (node.title && inventory.includes(node.title)) {
    const reference = Object.keys(node.properties).length === 1 && Object.hasOwn(node.properties, 'id') ? ' (ID reference)' : '';
    return `${node.title}${reference}`;
  }
  if (schema.$ref && seen.has(schema.$ref)) return 'recursive value';
  const next = new Set(seen);
  if (schema.$ref) next.add(schema.$ref);
  if (node.type === 'array') {
    const item = typeLabel(node.items, document, inventory, next, hint);
    return `array of ${item.includes(' or ') ? `(${item})` : item}`;
  }
  const choices = node.anyOf ?? node.oneOf;
  if (choices) return [...new Set(choices.map(value => typeLabel(value, document, inventory, next, hint)))].join(' or ');
  if (inventory.includes(hint) && node.type === 'object' && Object.keys(node.properties).length === 1 && Object.hasOwn(node.properties, 'id'))
    return `${hint} (ID reference)`;
  if (node.type === 'object' && typeof node.additionalProperties === 'object')
    return `map of ${typeLabel(node.additionalProperties, document, inventory, next)}`;
  return Array.isArray(node.type) ? node.type.join(' or ') : node.type ?? (Object.hasOwn(node, 'const') ? typeof node.const : 'JSON value');
}

export function constraints(schema, document, {includeEnum = true} = {}) {
  const node = shape(schema, document);
  const facts = [];
  if (Object.hasOwn(node, 'const')) facts.push(`exact value ${JSON.stringify(node.const)}`);
  else if (node.enum && includeEnum) facts.push(`schema enum: ${node.enum.map(value => JSON.stringify(value)).join(', ')}`);
  for (const [key, label] of [['minimum', 'minimum'], ['maximum', 'maximum'], ['minLength', 'minimum length'],
    ['maxLength', 'maximum length'], ['minItems', 'minimum items'], ['maxItems', 'maximum items'],
    ['minProperties', 'minimum keys'], ['format', 'format']])
    if (Object.hasOwn(node, key)) facts.push(`${label}: ${node[key]}`);
  if (node.uniqueItems) facts.push('distinct items');
  if (node.pattern || node.not?.pattern) facts.push('pattern restrictions (see schema)');
  if (node.oneOf || node.anyOf || node.not || node.if) facts.push('conditional constraints (see schema)');
  return facts.join('; ');
}

export function relationships(diagram) {
  return diagram.split('\n').flatMap(line => {
    const match = line.match(/^  (\w+)(?: "1")? ([.*<>|\-]+)(?: "([^"]+)")? (\w+)(?: : (.+))?$/);
    return match ? [{from: match[1], arrow: match[2], cardinality: match[3] ?? '', to: match[4], label: match[5] ?? ''}] : [];
  });
}

export function loadReference(repositoryRoot = root) {
  const inventory = modelInventory(repositoryRoot);
  const noteKeys = [...Object.keys(interfaces), ...Object.keys(runtime), ...Object.keys(composition)];
  if (new Set(noteKeys).size !== noteKeys.length) throw new Error('Duplicate model documentation across families.');
  validateNotes(inventory);
  const corpus = readJSON(resolve(repositoryRoot, corpusPath));
  const examples = new Map(corpus.models.map(value => [value.model, value.valid[0]]));
  const compact = dotExample(repositoryRoot);
  examples.set('Dot', compact);
  examples.set('Contract', compact.contracts[0]);
  examples.set('Payload', compact.runtimes[0].deployments[0].manifest.payload);
  examples.set('Connector', compact.connectors[0]);
  examples.set('ConnectorBinding', compact.runtimes[0].deployments[0].services[0].connectorBindings[0]);
  // Real file examples reuse the migrated canonical definitions and pins, not
  // invented URLs. EnvFile remains explicitly shape-only: none is catalogued.
  const canonical = readJSON(resolve(repositoryRoot, 'DOT-Repository/DOTs/external/Prometheus/3.15.1/dot.json'));
  const deployments = canonical.runtimes.flatMap(runtime => runtime.deployments);
  const manifest = type => {
    const selected = deployments.find(deployment => deployment.manifest.type === type)?.manifest;
    if (!selected) throw new Error(`Canonical Prometheus example is missing ${type}`);
    return selected;
  };
  for (const [name, type] of [['DockerCompose', 'DOCKER_COMPOSE'], ['KubernetesManifest', 'KUBERNETES_MANIFEST'],
    ['Vagrantfile', 'VAGRANTFILE'], ['HelmChart', 'HELM_CHART']]) examples.set(name, manifest(type));
  const values = manifest('HELM_CHART').values?.[0];
  const config = deployments.flatMap(deployment => deployment.services)
    .flatMap(service => service.config?.configFiles ?? []).find(file => file.payload);
  if (!values || !config) throw new Error('Canonical Prometheus values/default configuration examples are missing');
  examples.set('HelmValues', values);
  examples.set('ConfigFile', config);
  const canonicalExamples = new Set(['Dot', 'Contract', 'Payload', 'Connector', 'ConnectorBinding',
    'DockerCompose', 'KubernetesManifest', 'Vagrantfile', 'HelmChart', 'HelmValues', 'ConfigFile']);
  const java = readdirSync(resolve(repositoryRoot, javaRoot), {recursive: true})
    .filter(path => path.endsWith('.java'));
  const edges = relationships(completeDiagram(repositoryRoot));
  const authorities = ['DOT-Repository/Schema/schema.json', 'DOT-Repository/Schema/composition-v1.schema.json',
    'DOT-Repository/DOTs/external/Prometheus/3.15.1/dot.json'];
  const models = inventory.map(name => {
    const schemaPath = name === 'Dot' ? 'DOT-Repository/Schema/schema.json' : name === 'Composition'
      ? 'DOT-Repository/Schema/composition-v1.schema.json' : `DOT-Repository/Schema/models/${name}.schema.json`;
    const document = readJSON(resolve(repositoryRoot, schemaPath));
    const value = fieldsFor(document);
    const note = notes[name];
    if (!note.purpose?.trim() || !note.guidance?.trim()) throw new Error(`Missing purpose/guidance: ${name}`);
    for (const field of Object.keys(note.fields ?? {}))
      if (!Object.hasOwn(value.properties, field)) throw new Error(`Orphan field explanation: ${name}.${field}`);
    const fields = Object.entries(value.properties).map(([field, definition]) => {
      // Reviewed explanations add usage and acceptance boundaries that a short
      // schema annotation cannot convey; shapes and constraints stay generated.
      const meaning = note.fields?.[field] || description(definition, document);
      if (!meaning?.trim()) throw new Error(`Missing field explanation: ${name}.${field}`);
      const hint = edges.find(edge => edge.from === name && edge.label.replace(/ \(ref\)$/, '') === field)?.to ?? '';
      return {name: field, type: typeLabel(definition, document, inventory, new Set(), hint), required: value.required.includes(field),
        meaning, constraints: constraints(definition, document)};
    });
    const sources = java.filter(path => path.split('/').at(-1) === `${name}.java`);
    if (sources.length !== 1) throw new Error(`Expected one Java authority: ${name}`);
    const sourcePath = `${javaRoot}/${sources[0]}`;
    authorities.push(schemaPath, sourcePath);
    if (!examples.has(name)) throw new Error(`Missing compatibility example: ${name}`);
    return {name, group: groupFor(name), purpose: note.purpose, guidance: note.guidance, fields,
      variants: value.variants ?? [], values: Object.hasOwn(value, 'const') ? [value.const] : value.enum,
      scalar: Object.keys(value.properties).length === 0, scalarType: typeLabel(document, document, []),
      constraints: constraints(document, document, {includeEnum: !value.enum}), example: examples.get(name),
      canonical: canonicalExamples.has(name),
      relationships: edges.filter(edge => edge.from === name || edge.to === name), sourcePath, schemaPath};
  });
  const version = readFileSync(resolve(repositoryRoot, 'VERSION'), 'utf8').trim();
  const refs = sourceRefs(repositoryRoot, version);
  if (refs.catalogue !== 'main') {
    const catalogueRoot = resolve(repositoryRoot, 'DOT-Repository');
    const git = args => execFileSync('git', args, {cwd: catalogueRoot, encoding: 'utf8'}).trim();
    if (git(['rev-parse', 'HEAD']) !== refs.catalogue ||
        git(['status', '--porcelain', '--untracked-files=all', '--', 'Schema']))
      throw new Error('Release reference generation requires the pinned catalogue and clean schemas.');
  }
  return {version, sourceRefs: refs, models,
    authorities: [...new Set(authorities)], publicInputs: [...new Set([...publicInputs, ...models.map(model => model.sourcePath)])]};
}

function modelLink(name) { return `xref:model-${groupFor(name)}.adoc#model-${name}[${name}]`; }
function relationshipText(model, edge, link = modelLink, escape = String) {
  const other = edge.from === model.name ? edge.to : edge.from;
  const kind = edge.arrow.includes('|') ? 'inheritance' : edge.arrow === '..>' ? 'ID/name reference'
    : edge.arrow === '*--' ? 'containment' : 'typed association';
  return `${edge.from === model.name ? 'To' : 'From'} ${link(other)}: ${kind}${edge.label ? ` via ${escape(edge.label)}` : ''}${edge.cardinality ? `; diagram multiplicity ${escape(edge.cardinality)}` : ''}.`;
}

export function renderChapter(reference, key) {
  const title = chapters.find(([name]) => name === key)?.[1];
  if (!title) throw new Error(`Unknown documentation chapter: ${key}`);
  const lines = [`= ${title}`, ':page-toclevels: 2', '', '// Generated by model-reference.mjs; edit Java/schema authority or reviewed model notes, not this projection.', '',
    'xref:model-reference.adoc[How to read this reference] explains full objects versus ID-only views, conditional fields and validation boundaries.', ''];
  for (const model of reference.models.filter(value => value.group === key)) {
    const links = sourceLinks(reference, model);
    lines.push(`[#model-${model.name}]`, `== ${model.name}`, '', model.purpose, '', model.guidance, '',
      `${links.java}[Java authority] | ${links.schema}[Generated JSON Schema]`, '');
    if (model.variants.length) lines.push(`*Manifest alternatives:* ${model.variants.map(modelLink).join(', ')}.`, '');
    if (model.values) lines.push(`*Exact JSON values:* ${model.values.map(value => `\`${value}\``).join(', ')}.`, '');
    if (model.fields.length) {
      lines.push('[cols="2,2,2,6",options="header"]', '|===', '| JSON field | Value | Base presence | Meaning and constraints');
      for (const field of model.fields) lines.push(`| \`${cell(field.name)}\` | ${cell(field.type)} | ${field.required ? 'Required' : 'Conditional / optional'} | ${cell(field.meaning)}${field.constraints ? ` ${cell(field.constraints)}.` : ''}`);
      lines.push('|===', '');
    } else lines.push(`*JSON representation:* ${model.scalarType}${model.constraints ? `; ${model.constraints}` : ''}.`, '');
    if (model.relationships.length) lines.push('*Relationships*', '', ...model.relationships.map(edge => `* ${relationshipText(model, edge)}`), '');
    lines.push(model.canonical ? '.Example derived from the canonical Prometheus definition (not a second product)' : '.Shape example from the reviewed Java compatibility corpus (not a runnable deployment)',
      '[source,json]', '----', JSON.stringify(model.example, null, 2), '----', '');
  }
  return lines.join('\n');
}

export function verifyPublicReference(repositoryRoot = root) {
  const receipt = readJSON(resolve(repositoryRoot, manifestPath));
  const publicTypes = [...readFileSync(resolve(repositoryRoot, 'DOT-Docs/modules/dot-design/attachments/diagrams/domain-complete.mmd'), 'utf8').matchAll(/^\s+class (\w+)/gm)].map(match => match[1]).sort();
  const java = readdirSync(resolve(repositoryRoot, javaRoot), {recursive: true}).filter(path => path.endsWith('.java'));
  const expectedInputs = [...publicInputs, ...publicTypes.map(name => {
    const paths = java.filter(path => path.split('/').at(-1) === `${name}.java`);
    if (paths.length !== 1) throw new Error(`Expected one public Java source: ${name}`);
    return `${javaRoot}/${paths[0]}`;
  })];
  for (const [actual, expected] of [[receipt.publicInputs, expectedInputs], [receipt.outputs, chapters.map(([key]) => pagePath(key))]])
    if (JSON.stringify(Object.keys(actual ?? {}).sort()) !== JSON.stringify([...expected].sort()))
      throw new Error('Incomplete or unexpected model reference source/output inventory.');
  if (receipt.version !== readFileSync(resolve(repositoryRoot, 'VERSION'), 'utf8').trim()) throw new Error('Model reference version differs from source.');
  if (JSON.stringify(receipt.sourceRefs) !== JSON.stringify(sourceRefs(repositoryRoot, receipt.version)))
    throw new Error('Model reference source links differ from the selected version and catalogue.');
  for (const [path, hash] of Object.entries({...receipt.publicInputs, ...receipt.outputs}))
    if (digest(repositoryRoot, path) !== hash) throw new Error(`Stale or modified model reference: ${path}`);
  if (JSON.stringify(receipt.models) !== JSON.stringify(publicTypes)) throw new Error('Reference inventory differs from the complete diagram.');
  return receipt;
}

export function generateReference(repositoryRoot = root, check = false) {
  const reference = loadReference(repositoryRoot);
  const outputs = Object.fromEntries(chapters.map(([key]) => [pagePath(key), renderChapter(reference, key)]));
  const receipt = {version: reference.version, sourceRefs: reference.sourceRefs, models: reference.models.map(model => model.name),
    publicInputs: Object.fromEntries(reference.publicInputs.map(path => [path, digest(repositoryRoot, path)])),
    authorities: Object.fromEntries(reference.authorities.map(path => [path, digest(repositoryRoot, path)])),
    outputs: Object.fromEntries(Object.entries(outputs).map(([path, content]) => [path, sha256(content)]))};
  outputs[manifestPath] = JSON.stringify(receipt, null, 2) + '\n';
  for (const [path, content] of Object.entries(outputs)) {
    const destination = resolve(repositoryRoot, path);
    if (check) {
      if (!existsSync(destination) || readFileSync(destination, 'utf8') !== content) throw new Error(`Model reference drift: ${path}; run task docs:domain:generate.`);
    } else { mkdirSync(dirname(destination), {recursive: true}); writeFileSync(destination, content); }
  }
  return reference;
}

export function verifyPublishedReference(site, version, repositoryRoot = root) {
  if (!/^[A-Za-z0-9.-]+$/.test(version)) throw new Error('Expected an explicit Antora component version.');
  const base = resolve(site, 'DOT-Design', version, 'dot-domain');
  const overview = readFileSync(resolve(base, 'index.html'), 'utf8');
  const entry = readFileSync(resolve(base, 'model-reference.html'), 'utf8');
  const receipt = readJSON(resolve(repositoryRoot, manifestPath));
  if (!overview.includes('href="model-reference.html"')) throw new Error('Missing published model-reference navigation.');
  for (const [key] of chapters) {
    if (!entry.includes(`href="model-${key}.html"`) || !overview.includes(`href="model-${key}.html"`))
      throw new Error(`Missing published chapter navigation: ${key}`);
    const html = readFileSync(resolve(base, `model-${key}.html`), 'utf8');
    for (const name of receipt.models.filter(model => groupFor(model) === key))
      if (!html.includes(`id="model-${name}"`)) throw new Error(`Missing published model section: ${name}`);
  }
  for (const filename of ['dot-domain-a4.pdf', 'dot-domain-reference.pdf']) {
    const href = `_attachments/${filename}`;
    if (!entry.includes(`href="${href}"`)) throw new Error(`Missing PDF download link: ${filename}`);
    const source = readFileSync(resolve(repositoryRoot, 'DOT-Docs/modules/dot-domain/attachments', filename));
    if (!source.equals(readFileSync(resolve(base, href)))) throw new Error(`Published PDF differs from reviewed artifact: ${filename}`);
  }
  return receipt.models.length;
}

export function referenceHTML(reference, overview = '') {
  const link = name => `<a href="#model-${name}">${escapeHTML(name)}</a>`;
  const models = key => reference.models.filter(model => model.group === key).map(model => {
    const links = sourceLinks(reference, model);
    const fields = model.fields.length ? `<table><thead><tr><th>JSON field</th><th>Value</th><th>Base presence</th><th>Meaning / constraints</th></tr></thead><tbody>${model.fields.map(field =>
      `<tr><td><code>${escapeHTML(field.name)}</code></td><td>${escapeHTML(field.type)}</td><td>${field.required ? 'Required' : 'Conditional / optional'}</td><td>${escapeHTML(field.meaning)} ${escapeHTML(field.constraints)}</td></tr>`).join('')}</tbody></table>` : `<p><b>JSON representation:</b> ${escapeHTML(model.scalarType)}. ${escapeHTML(model.constraints)}</p>`;
    return `<section class="model"><h3 id="model-${model.name}">${escapeHTML(model.name)}</h3><p class="purpose">${escapeHTML(model.purpose)}</p><p>${escapeHTML(model.guidance)}</p>
      <p class="sources"><a href="${escapeHTML(links.java)}">Java authority</a> / <a href="${escapeHTML(links.schema)}">Generated JSON Schema</a></p>
      ${model.variants.length ? `<p><b>Manifest alternatives:</b> ${model.variants.map(link).join(', ')}.</p>` : ''}
      ${model.values ? `<p><b>Exact JSON values:</b> ${model.values.map(value => `<code>${escapeHTML(value)}</code>`).join(', ')}.</p>` : ''}${fields}
      ${model.relationships.length ? `<h4>Relationships</h4><ul>${model.relationships.map(edge => `<li>${relationshipText(model, edge, link, escapeHTML)}</li>`).join('')}</ul>` : ''}
      <h4>${model.canonical ? 'Canonical Prometheus projection' : 'Java compatibility shape example - not runnable'}</h4><pre style="orphans:4;widows:4">${escapeHTML(JSON.stringify(model.example, null, 2))}</pre></section>`;
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>DOT-Domain comprehensive model reference</title><style>
    @page{size:A4 portrait;margin:15mm 13mm 17mm}@page overview{size:A4 landscape}.overview{page:overview;break-before:page;break-after:page}.overview svg{display:block;width:100%;height:auto;max-width:none!important}*{box-sizing:border-box}body{margin:0;color:#172033;font:12px/1.45 Arial,Helvetica,sans-serif}h1{font-size:30px;line-height:1.15;color:#163e71}h2{font-size:22px;color:#163e71;break-after:avoid}h3{font-size:18px;border-top:2px solid #9bb6d1;padding-top:10px;margin-top:24px;break-after:avoid}h4{font-size:12px;margin:12px 0 5px;break-after:avoid}p{margin:7px 0;orphans:3;widows:3}a{color:#164f8d;text-decoration:none}code,pre{font-family:monospace;font-size:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f2f5f9;padding:9px;border-left:3px solid #b5c8db}table{border-collapse:collapse;width:100%;table-layout:fixed;margin:10px 0;font-size:10.5px}th,td{border:1px solid #ccd7e1;padding:6px;vertical-align:top;overflow-wrap:anywhere}th{background:#e8eff7;text-align:left}th:nth-child(1){width:19%}th:nth-child(2){width:21%}th:nth-child(3){width:15%}th:nth-child(4){width:45%}thead{display:table-header-group}tr{break-inside:avoid}.chapter{break-before:page}.purpose{font-weight:bold}.sources{font-size:10px;color:#526478}.cover{padding-top:20px}.boundary{background:#f2f5f9;border-left:4px solid #366d9e;padding:10px}ul{padding-left:20px}li{margin:3px 0}
    </style><section class="cover"><h1>DOT-Domain<br>Comprehensive model reference</h1><p>${escapeHTML(reference.version)} / ${reference.models.length} public types / generated structural reference and reviewed explanations</p>
    <p>Read this alongside the single-page A4 model overview. This guide explains each building block, its JSON fields and its relationships. Java models and their generated schemas remain authoritative.</p>
    <div class="boundary"><b>How to read the tables</b><p>Required means required by the base schema for the full standalone type. Conditional / optional does not mean always omittable: parent context and conditional rules can require a value. Skill and service Contract references have intentional ID-only views. Java constructor defaults do not waive raw JSON requirements. Defaults not declared by the schema are not inferred by this generator.</p>
    <p>Relationships come from the existing Java-derived Mermaid graph. Diagram multiplicities are association guidance; the field table, conditional schema and Java validation determine valid documents. An incoming relationship is not exclusive ownership.</p>
    <p>Current-source breaking change after the historical 0.3.0 baseline: one shared Payload references file documents by HTTPS URL and SHA-256. Five manifest-document owners require it; ConfigFile.payload optionally uses it. There is no inline-text or Base64 fallback. Valid Contract JSON keeps the same URL/hash shape, although Java callers must replace ContractPayload with Payload. Published stable-tag documentation retains its historical baseline.</p>
    <p>Java/schema checks establish declaration validity, not cross-DOT resolution, network reachability, authorization or live acceptance. Locks, resolved endpoints and runtime state belong to the CLI, not this portable model inventory.</p></div>
    <h2>Reading route</h2><ol>${chapters.map(([key, title]) => `<li><a href="#chapter-${key}">${title}</a><p>${reference.models.filter(model => model.group === key).map(model => link(model.name)).join(' / ')}</p></li>`).join('')}</ol>
    <p>Canonical Prometheus projections retain real declarations and pins, including manifest and default-file Payload references. Other examples come from the existing reviewed Java compatibility corpus and illustrate individual value shapes only; they can use placeholder URLs, images or graph references and are not runnable product recommendations. In particular, the catalogue has no EnvFile declaration, so its example is shape-only, not a downloadable dotenv recommendation.</p></section>
    ${overview ? `<section class="overview"><h2>Core relationships at a glance</h2>${overview}<p>Diamond: containment. Solid arrow: typed association. Dashed arrow: ID/name reference. Blue: aggregate roots. Purple: manifest base. This compact diagram omits supporting types; every public type and relationship is explained in the following chapters.</p></section>` : ''}
    ${chapters.map(([key, title]) => `<section class="chapter"><h2 id="chapter-${key}">${title}</h2>${models(key)}</section>`).join('')}</html>`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check-site')) {
    const start = process.argv.indexOf('--check-site');
    const count = verifyPublishedReference(process.argv[start + 1], process.argv[start + 2]);
    console.log(`Published reference verified: ${count} model sections, five chapters, navigation and exact PDF downloads.`);
  } else if (process.argv.includes('--check-public')) { verifyPublicReference(); console.log('Committed comprehensive reference and public-source hashes verified (not private-schema drift).'); }
  else { const reference = generateReference(root, process.argv.includes('--check')); console.log(`Comprehensive reference ${process.argv.includes('--check') ? 'verified' : 'generated'}: ${reference.models.length} public types.`); }
}
