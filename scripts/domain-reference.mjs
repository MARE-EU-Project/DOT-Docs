// Presentation projections only: Java-generated diagrams/schemas and canonical
// catalogue bytes remain authoritative. No portable model is defined here.
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const theme = JSON.parse(readFileSync(resolve(root, 'DOT-Docs/mermaid-config.json'), 'utf8')).themeVariables;
export const diagramPath = 'DOT-Docs/modules/dot-design/attachments/diagrams/domain-complete.mmd';
export const a4DiagramPath = 'DOT-Docs/modules/dot-design/attachments/diagrams/domain-a4.mmd';
export const beginExample = '<!-- BEGIN GENERATED DOT EXAMPLE -->';
export const endExample = '<!-- END GENERATED DOT EXAMPLE -->';

export function modelInventory(repositoryRoot = root) {
  return ['Dot', 'Composition', ...readdirSync(resolve(repositoryRoot, 'DOT-Repository/Schema/models'))
    .filter(name => name.endsWith('.schema.json')).map(name => name.replace('.schema.json', ''))].sort();
}

// The Java AST generator owns declared instance fields and enum constants.
// Translate its PlantUML members rather than maintaining a second inventory.
export function diagramModels(repositoryRoot = root) {
  const source = readFileSync(resolve(repositoryRoot, 'DOT-Docs/modules/ROOT/attachments/dot-domain.class-diagram.puml'), 'utf8');
  return new Map([...source.matchAll(/^\s*(abstract class|class|enum) "([^"]+)" as (\w+)[^\n]*\{\n([\s\S]*?)^\s*\}/gm)]
    .map(([, kind, name, alias, body]) => {
      const fields = [...body.matchAll(/^\s*([+~#-]) (\w+): (.+?)(?: \{readOnly\})?$/gm)]
        .map(([, visibility, name, type]) => ({visibility, name, type}));
      const values = kind === 'enum' ? [...body.matchAll(/^\s*([A-Z][A-Z0-9_]*)$/gm)].map(match => match[1]) : [];
      return [name, {name, alias, kind, fields, values}];
    }));
}

// Mermaid supports one generic delimiter pair; nested pairs must be escaped
// or List<Map<String, Object>> is silently rendered with scrambled brackets.
export function mermaidType(type) {
  let depth = 0;
  return [...type].map(character => character === '<' ? (depth++ === 0 ? '~' : '&lt;')
    : character === '>' ? (--depth === 0 ? '~' : '&gt;') : character).join('');
}

export function assertRenderedMembers(models, rendered) {
  for (const model of models) {
    const labels = rendered[model.name];
    if (!labels) throw new Error(`Rendered class missing: ${model.name}`);
    for (const field of model.fields) {
      const label = `${field.visibility}${field.type} ${field.name}`;
      if (!labels.includes(label)) throw new Error(`Rendered field missing or malformed: ${model.name}.${field.name} (${label})`);
    }
    for (const value of model.values)
      if (!labels.includes(value)) throw new Error(`Rendered enum value missing: ${model.name}.${value}`);
    if (labels.filter(label => /^[+~#-]/.test(label)).length !== model.fields.length)
      throw new Error(`Rendered field count differs: ${model.name}`);
  }
}

export function mermaidClass(model, indent = '  ') {
  const lines = [`${indent}class ${model.name} {`];
  if (model.kind === 'enum') lines.push(`${indent}  <<enumeration>>`);
  if (model.kind === 'abstract class') lines.push(`${indent}  <<abstract>>`);
  lines.push(...model.values.map(value => `${indent}  ${value}`));
  for (const {visibility, name, type} of model.fields)
    lines.push(`${indent}  ${visibility}${mermaidType(type)} ${name}`);
  lines.push(`${indent}}`);
  return lines.join('\n');
}

// Focus diagrams retain their authored layout/relationships, but every class
// shown gets its complete declared field list from the same Java inventory.
export function refreshDiagramMembers(source, repositoryRoot = root) {
  const models = diagramModels(repositoryRoot);
  return source.replace(/^([ \t]*)class (\w+)(?:[ \t]*\{\n[\s\S]*?^\1\})?[ \t]*$/gm,
    (whole, indent, name) => {
      if (!models.has(name)) throw new Error(`Unknown model class in field diagram: ${name}`);
      return mermaidClass(models.get(name), indent);
    });
}

export function completeDiagram(repositoryRoot = root) {
  const source = readFileSync(resolve(repositoryRoot, 'DOT-Docs/modules/ROOT/attachments/dot-domain.class-diagram.puml'), 'utf8');
  const wanted = new Set(modelInventory(repositoryRoot));
  const types = new Map([...diagramModels(repositoryRoot).values()]
    .filter(model => wanted.has(model.name)).map(model => [model.alias, model]));
  if (new Set([...types.values()].map(type => type.name)).size !== wanted.size)
    throw new Error('Generated Java diagram does not cover every exported model; run mvn clean verify first.');
  const group = name => name.startsWith('eu_mare6g_dot_domain_composition_') ? 'Compositions'
    : name.startsWith('eu_mare6g_dot_domain_connector_') ? 'Connectors'
    : name.startsWith('eu_mare6g_dot_domain_contract_') ? 'Contracts'
    : name.startsWith('eu_mare6g_dot_domain_runtime_') ? 'Runtimes'
    : name.startsWith('eu_mare6g_dot_domain_deployment_manifest_') ? 'Manifests'
    : name.startsWith('eu_mare6g_dot_domain_deployment_config_') ? 'ServiceConfiguration'
    : name.startsWith('eu_mare6g_dot_domain_deployment_') ? 'Deployments' : 'Identity';
  const groups = new Map();
  for (const [alias, type] of types) {
    const family = group(alias);
    if (!groups.has(family)) groups.set(family, []);
    groups.get(family).push(type);
  }
  const lines = ['---', 'config:', '  layout: dagre', '  class:', '    hideEmptyMembersBox: true', '---',
    'classDiagram', '  direction LR', '  accTitle: Complete DOT-Domain class diagram',
    `  accDescr: All ${wanted.size} exported public model types, their declared instance fields and enum values. Inherited fields appear on their superclass with inheritance arrows. Accessors, static constants and validation implementation classes are omitted.`, ''];
  for (const [family, values] of groups) {
    lines.push(`  namespace ${family} {`);
    for (const model of values) lines.push(mermaidClass(model, '    '));
    lines.push('  }', '');
  }
  for (const line of source.split('\n')) {
    const relation = line.match(/^(\w+) "1" (.*?) "([^"]+)" (\w+) : (.+)$/);
    if (relation && types.has(relation[1]) && types.has(relation[4])) {
      const [, from, arrow, cardinality, to, label] = relation;
      const symbol = label.endsWith('(ref)') ? '..>' : arrow.startsWith('*') ? '*--' : '-->';
      lines.push(`  ${types.get(from).name} "1" ${symbol} "${cardinality}" ${types.get(to).name} : ${label}`);
    }
    const inheritance = line.match(/^(\w+) <\|.*? (\w+)$/);
    if (inheritance && types.has(inheritance[1]) && types.has(inheritance[2]))
      lines.push(`  ${types.get(inheritance[1]).name} <|-- ${types.get(inheritance[2]).name}`);
  }
  // String-valued keys are logical references, not embedded objects. Keep
  // these document-level relationships separate from Java containment.
  lines.push('  Vertex ..> Dot : dotId / source', '  Edge ..> Vertex : from / to',
    '  Channel ..> Connector : fromConnector / toConnector',
    '  Connector ..> Contract : contractId / selector',
    '  ConnectorBinding ..> Connector : connectorId', '  ConnectorBinding ..> ServicePort : port',
    '');
  for (const {name, kind} of types.values()) {
    const colours = ['Dot', 'Composition'].includes(name) ? [theme.primaryColor, theme.primaryBorderColor]
      : kind === 'enum' ? [theme.noteBkgColor, theme.noteBorderColor]
      : name === 'Manifest' ? [theme.secondaryColor, theme.secondaryBorderColor]
        : [theme.tertiaryColor, theme.tertiaryBorderColor];
    const text = kind === 'enum' ? theme.noteTextColor : theme.primaryTextColor;
    lines.push(`  style ${name} fill:${colours[0]},stroke:${colours[1]},color:${text},stroke-width:1.5px`);
  }
  return lines.join('\n') + '\n';
}

export function dotExample(repositoryRoot = root) {
  const canonical = JSON.parse(readFileSync(resolve(repositoryRoot, 'DOT-Repository/DOTs/external/Prometheus/3.15.1/dot.json')));
  const runtime = canonical.runtimes.find(value => value.platform.engine === 'DOCKER');
  const deployment = structuredClone(runtime.deployments.find(value => value.id === 'docker-compose'));
  const connector = canonical.connectors.find(value => value.id === 'build-information');
  for (const service of deployment.services)
    service.connectorBindings = service.connectorBindings.filter(binding => binding.connectorId === connector.id);
  return {id: canonical.id, name: canonical.name, version: canonical.version,
    groups: canonical.groups, metadata: canonical.metadata, skills: [canonical.skills[0]],
    contracts: canonical.contracts, connectors: [connector], runtimes: [{platform: runtime.platform, deployments: [deployment]}]};
}

export function a4Projection(repositoryRoot = root) {
  const full = completeDiagram(repositoryRoot);
  const core = ['Dot', 'Skill', 'Contract', 'Connector', 'Runtime', 'Platform', 'Deployment',
    'Manifest', 'Service', 'Configuration', 'Composition', 'Vertex',
    'Edge', 'Channel', 'Materializer', 'DeploymentInputs', 'EdgeProbe'];
  const edges = [...full.matchAll(/^  (\w+)(?: "1")? ([.*<>|\-]+)(?: "([^"]+)")? (\w+)(?: : (.+))?$/gm)]
    .map(([, from, arrow, count, to, label]) => ({from, to, arrow, count, label}));
  const extra = new Map(core.map(name => [name, []]));
  for (const name of modelInventory(repositoryRoot).filter(name => !core.includes(name))) {
    const owners = core.flatMap(owner => {
      const pending = [[owner, 0]], visited = new Set();
      while (pending.length) {
        const [node, depth] = pending.shift();
        if (node === name) return [{owner, depth}];
        if (visited.has(node)) continue;
        visited.add(node);
        for (const edge of edges.filter(edge => edge.from === node && edge.arrow !== '..>'))
          pending.push([edge.to, depth + 1]);
      }
      return [];
    }).sort((a, b) => a.depth - b.depth || core.indexOf(a.owner) - core.indexOf(b.owner));
    if (!owners.length) throw new Error(`No generated relationship connects supporting type ${name}`);
    extra.get(owners[0].owner).push(name);
  }
  return {core, edges, extra};
}

export function a4Diagram(repositoryRoot = root) {
  const {core, edges} = a4Projection(repositoryRoot);
  const lines = ['---', 'config:', '  layout: elk', '  class:', '    hideEmptyMembersBox: true',
    '    nodeSpacing: 16', '    rankSpacing: 25', '    padding: 6', '---', 'classDiagram', '  direction LR',
    '  accTitle: DOT-Domain A4 overview',
    '  accDescr: Core class relationships. The accompanying generated family inventory covers every supporting public type; the complete diagram shows every type individually.', ''];
  for (const name of core) lines.push(`  class ${name}`);
  lines.push(...new Set(edges.filter(edge => core.includes(edge.from) && core.includes(edge.to))
    .map(edge => `  ${edge.from} ${edge.arrow} ${edge.to}`)));
  lines.push(...completeDiagram(repositoryRoot).split('\n').filter(line => /^  style /.test(line) && core.includes(line.split(' ')[3])), '');
  return lines.join('\n');
}

const fieldDiagramNames = ['overview-concepts', 'domain-interfaces', 'domain-runtime', 'domain-composition'];

export function exampleBlock(repositoryRoot = root) {
  return `${beginExample}\n\n\`\`\`json\n${JSON.stringify(dotExample(repositoryRoot), null, 2)}\n\`\`\`\n\n${endExample}`;
}

export function updateReadme(text, diagram, example) {
  for (const marker of ['BEGIN COMPLETE DOMAIN DIAGRAM', 'END COMPLETE DOMAIN DIAGRAM',
    'BEGIN A4 DOMAIN DIAGRAM', 'END A4 DOMAIN DIAGRAM', 'BEGIN GENERATED DOT EXAMPLE', 'END GENERATED DOT EXAMPLE']) {
    if (text.split(`<!-- ${marker} -->`).length !== 2) throw new Error(`README requires exactly one ${marker} marker`);
  }
  return text.replace(/(<!-- BEGIN COMPLETE DOMAIN DIAGRAM -->)[\s\S]*?(<!-- END COMPLETE DOMAIN DIAGRAM -->)/,
    (_, open, close) => `${open}\n\n\`\`\`mermaid\n${diagram.trimEnd()}\n\`\`\`\n\n${close}`)
    .replace(/(<!-- BEGIN A4 DOMAIN DIAGRAM -->)[\s\S]*?(<!-- END A4 DOMAIN DIAGRAM -->)/,
      (_, open, close) => `${open}\n\n\`\`\`mermaid\n${a4Diagram().trimEnd()}\n\`\`\`\n\n${close}`)
    .replace(/```mermaid\n[\s\S]*?\n```/g, (block) => {
      for (const name of fieldDiagramNames.filter(name => name !== 'overview-concepts')) {
        const source = readFileSync(resolve(root, `DOT-Docs/modules/dot-design/attachments/diagrams/${name}.mmd`), 'utf8');
        const title = source.match(/^  accTitle: (.+)$/m)?.[1];
        if (title && block.includes(`  accTitle: ${title}\n`)) return `\`\`\`mermaid\n${refreshDiagramMembers(source).trimEnd()}\n\`\`\``;
      }
      return block;
    })
    .replace(new RegExp(`${beginExample}[\\s\\S]*?${endExample}`), () => example);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const diagram = completeDiagram();
  const a4 = a4Diagram();
  const readmePath = resolve(root, 'DOT-Domain/README.md');
  const current = readFileSync(readmePath, 'utf8');
  for (const name of fieldDiagramNames) {
    const path = resolve(root, `DOT-Docs/modules/dot-design/attachments/diagrams/${name}.mmd`);
    const before = readFileSync(path, 'utf8');
    const after = refreshDiagramMembers(before);
    if (process.argv.includes('--check')) {
      if (before !== after) throw new Error(`Diagram fields are stale: ${name}; run task docs:domain:generate.`);
    } else writeFileSync(path, after);
  }
  const next = updateReadme(current, diagram, exampleBlock());
  if (process.argv.includes('--check')) {
    if (readFileSync(resolve(root, diagramPath), 'utf8') !== diagram
        || readFileSync(resolve(root, a4DiagramPath), 'utf8') !== a4 || current !== next)
      throw new Error('Domain README projection is stale; run task docs:domain:generate.');
  } else {
    writeFileSync(resolve(root, diagramPath), diagram);
    writeFileSync(resolve(root, a4DiagramPath), a4);
    writeFileSync(readmePath, next);
  }
}
