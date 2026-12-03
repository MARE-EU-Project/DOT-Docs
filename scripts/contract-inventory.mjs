// Documentation projection only. dotx remains the Contract resolver/validator.
import {readFileSync, writeFileSync, readdirSync, lstatSync} from 'node:fs';
import {resolve, dirname, relative, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const begin = '<!-- BEGIN GENERATED INTERFACE CONTRACTS -->';
export const end = '<!-- END GENERATED INTERFACE CONTRACTS -->';
export const releasesBegin = '<!-- BEGIN GENERATED PRODUCT RELEASES -->';
export const releasesEnd = '<!-- END GENERATED PRODUCT RELEASES -->';
const cell = value => String(value ?? '—').replaceAll('|', '&#124;').replaceAll('`', '&#96;').replace(/[\r\n]/g, ' ');
const code = value => '`' + cell(value) + '`';
const table = (headers, rows) => [headers.join(' | '), headers.map(() => '---').join(' | '), ...rows.map(row => row.join(' | '))].join('\n');

export function inventory(dot) {
  const provided = (dot.connectors ?? []).filter(connector => connector.role === 'PROVIDES');
  const required = (dot.connectors ?? []).filter(connector => connector.role === 'REQUIRES');
  const ports = [];
  for (const runtime of dot.runtimes ?? []) for (const deployment of runtime.deployments ?? [])
    for (const service of deployment.services ?? []) for (const port of service.ports ?? []) {
      const bindings = (service.connectorBindings ?? []).filter(binding => binding.port === port.name)
        .flatMap(binding => provided.filter(connector => connector.id === binding.connectorId));
      ports.push({deployment: deployment.id, service: service.id, port, bindings});
    }
  return {owned: dot.contracts ?? [], provided, required, ports};
}

function reference(connector, dot) {
  if (connector.contractId) {
    const owned = (dot.contracts ?? []).some(contract => contract.id === connector.contractId);
    const owner = connector.contractId.includes('::') ? connector.contractId.split('::')[0] : null;
    return `${code(connector.contractId)} · ${code(connector.selector)} · `
      + (owned ? 'owned declaration' : owner ? `origin ${code('repository://' + owner)} (derived from ID)` : '**unresolved owner**');
  }
  if (connector.requirement) return `Provider-neutral requirement ${code(connector.requirement)}; resolved through a Edge, not an owned API.`;
  return `**Contract gap:** explicit ${code((connector.protocols ?? []).join(', '))} / ${code((connector.mediaTypes ?? []).join(', '))} boundary.`;
}

export function block(dot) {
  const data = inventory(dot);
  const lines = [begin, '<details>', `<summary>Interface Contracts: ${data.owned.length} owned; ${data.provided.length} provided and ${data.required.length} required Integration Points</summary>`, '',
    'Generated from [dot.json](dot.json). This lists declarations and gaps; it is not live acceptance or a qualification result.', '', '### Owned Contracts', ''];
  for (const contract of data.owned) lines.push(`- [${cell(contract.id)}](${contract.payload.url}) — ${code(contract.standard)} ${code(contract.version ?? 'unversioned SDL')}; SHA-256 ${code(contract.payload.sha256)}.`);
  if (!data.owned.length) lines.push('**No owned Contract declared.** Required dependencies do not document this component’s exposed APIs. An explicitly implemented external Contract retains its originating identity below.');
  for (const [heading, connectors] of [['Provided Integration Points', data.provided], ['Required Integration Points', data.required]]) {
    lines.push('', `### ${heading}`, '');
    lines.push(connectors.length ? table(['Connector', 'Contract / requirement / gap'], connectors.map(connector => [code(connector.id), reference(connector, dot)])) : 'None declared.');
  }
  lines.push('', '### Declared listening endpoints', '');
  lines.push(data.ports.length ? table(['Deployment / service', 'Port', 'Provided Integration Points'], data.ports.map(item => [
    `${code(item.deployment)} / ${code(item.service)}`, `${code(item.port.name)} · ${code(item.port.protocol)} ${item.port.port}`,
    item.bindings.length ? item.bindings.map(connector => `${code(connector.id)} (${connector.contractId ? 'Contract-backed' : '**Contract gap**'})`).join(', ') : '**Contract gap:** no provided Integration Point bound to this port.'
  ])) : 'No listening service ports declared. Client-only, job and fixture policy still requires review; this is not an automatic Contract exemption.');
  lines.push('', 'Contract presence does not prove complete API coverage. Native-protocol gaps, authentication, enabled features and producer behavior require separate qualification.', '', '</details>', end);
  return lines.join('\n');
}

export function replaceBlock(text, generated, startMarker = begin, endMarker = end) {
  const starts = text.split(startMarker).length - 1, ends = text.split(endMarker).length - 1;
  if (starts === 0 && ends === 0) return text.trimEnd() + '\n\n' + generated + '\n';
  if (starts !== 1 || ends !== 1 || text.indexOf(endMarker) < text.indexOf(startMarker)) throw new Error('Malformed generated interface block');
  return text.slice(0, text.indexOf(startMarker)) + generated + text.slice(text.indexOf(endMarker) + endMarker.length);
}

function definitions(directory) {
  return readdirSync(directory, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name, 'en')).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symbolic link in catalogue: ${path}`);
    return entry.isDirectory() ? definitions(path) : entry.name === 'dot.json' ? [path] : [];
  });
}

export function generate(repositoryRoot = root, check = false) {
  const catalogue = join(repositoryRoot, 'DOT-Repository');
  const entries = definitions(join(catalogue, 'DOTs')).map(path => ({path, dot: JSON.parse(readFileSync(path, 'utf8'))}));
  if (!entries.length) throw new Error('No catalogue definitions found');
  const outputs = new Map();
  const rows = [];
  const products = new Map();
  for (const {path, dot} of entries) {
    const readme = join(dirname(path), 'README.md');
    if (!lstatSync(readme).isFile()) throw new Error(`Bundle README must be a regular file: ${readme}`);
    outputs.set(readme, replaceBlock(readFileSync(readme, 'utf8'), block(dot)));
    if (typeof dot.version === 'string' && dirname(path).split(/[\\/]/).at(-1) === dot.version) {
      const product = dirname(dirname(path));
      if (!products.has(product)) products.set(product, []);
      products.get(product).push({path, dot});
    }
    const data = inventory(dot);
    rows.push([`[${cell(dot.id)}](${relative(catalogue, readme).split('\\').join('/')})`, String(data.owned.length),
      String(data.provided.filter(connector => connector.contractId).length), String(data.required.filter(connector => connector.contractId).length),
      String(data.ports.filter(item => !item.bindings.some(connector => connector.contractId)).length),
      data.provided.some(connector => !connector.contractId) || data.ports.some(item => !item.bindings.some(connector => connector.contractId)) ? '**Exposed Contract gaps**' : data.provided.length ? 'Declarations present; qualification required' : '**No provided interface; review required**']);
  }
  for (const [product, releases] of products) {
    const readme = join(product, 'README.md');
    let existing;
    try {
      if (!lstatSync(readme).isFile()) throw new Error(`Product README must be a regular file: ${readme}`);
      existing = readFileSync(readme, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      existing = `# ${cell(releases[0].dot.name)}\n\nChoose an exact tool release below. Each release contains one complete \`dot.json\`\nwith its supported deployment choices. Read that release's prerequisites,\nreadiness and cleanup instructions before running it.\n\nRelease availability is not production qualification. Tool releases and DOT\ndefinition revisions are separate: Git commits and locks pin definition changes.\n`;
    }
    const generated = [releasesBegin, '',
      'Generated from the release definitions below; this table is navigation, not another catalogue index.', '',
      table(['Tool release', 'Definition', 'Readiness and first steps'], releases.map(({path, dot}) => [
        code(dot.version), `[${cell(dot.id)}](${relative(product, path).split('\\').join('/')})`,
        `[Read this release](${relative(product, join(dirname(path), 'README.md')).split('\\').join('/')})`
      ])), '', releasesEnd].join('\n');
    outputs.set(readme, replaceBlock(existing, generated, releasesBegin, releasesEnd));
  }
  outputs.set(join(catalogue, 'CONTRACT-INTERFACES.md'), ['# Declared interface Contract inventory', '',
    'Generated from every canonical `DOTs/**/dot.json`; this is documentation, not a second catalogue index or a compatibility engine.', '',
    'Owned declarations, implemented interfaces and required dependencies are separate. An HTML reference, protocol name or consumed Contract does not document an exposed API. Counts do not certify the implementation or enumerate every possible runtime route.', '',
    table(['DOT', 'Owned', 'Provided Contract Connectors', 'Required Contract Connectors', 'Ports without provided Contracts', 'Review status'], rows), '',
    'See [the Contract audit](CONTRACT-AUDIT.md) for official sources, native-standard limitations and source-derived evidence. SPARQL query and declared metrics exposition profiles have bounded support; update/dataset semantics, metric-family coverage and imported-Protobuf graphs remain separate work. No placeholder Contracts are added for missing capabilities.', ''].join('\n'));
  for (const [path, content] of outputs) {
    if (check && readFileSync(path, 'utf8') !== content) throw new Error(`Stale Contract inventory: ${relative(repositoryRoot, path)}`);
  }
  if (!check) for (const [path, content] of outputs) writeFileSync(path, content);
  return entries.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  console.log(`${check ? 'Checked' : 'Generated'} Contract inventories for ${generate(root, check)} DOTs.`);
}
