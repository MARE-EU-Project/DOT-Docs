import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inventory, block, replaceBlock, generate, begin, end} from './contract-inventory.mjs';

const dependency = {contractId: 'Producer@1.0.0::OpenAPI::HTTP', selector: '#/paths/~1ready/get'};
const consumer = () => ({id: 'Consumer@1.0.0', contracts: [], connectors: [{id: 'read-ready', role: 'REQUIRES', ...dependency}], runtimes: []});

test('required dependencies never become owned or exposed API declarations', () => {
  const data = inventory(consumer());
  assert.equal(data.owned.length, 0);
  assert.equal(data.provided.length, 0);
  assert.equal(data.required[0].contractId, dependency.contractId);
  assert.equal(data.required[0].selector, dependency.selector);
  assert.match(block(consumer()), /No owned Contract declared/);
  assert.match(block(consumer()), /No listening service ports declared/);
});

test('implemented origins remain external and port gaps are visible per deployment', () => {
  const dot = consumer();
  dot.connectors.push({id: 'serve-ready', role: 'PROVIDES', ...dependency});
  dot.runtimes.push({deployments: [{id: 'docker', services: [{id: 'api', ports: [{name: 'http', protocol: 'HTTP', port: 8080}, {name: 'metrics', protocol: 'HTTP', port: 9090}], connectorBindings: [{connectorId: 'serve-ready', port: 'http'}]}]}]});
  const data = inventory(dot);
  assert.equal(data.owned.length, 0);
  assert.equal(data.provided.length, 1);
  assert.equal(data.ports[0].bindings[0].contractId, dependency.contractId);
  assert.deepEqual(data.ports[1].bindings, []);
  const text = block(dot);
  assert.match(text, /origin `repository:\/\/Producer@1.0.0`/);
  assert.match(text, /Contract gap:\*\* no provided Integration Point bound/);
});

test('refresh preserves surrounding prose and rejects ambiguous generated markers', () => {
  const original = '# Human introduction\n\nPurpose and quickstart.\n';
  const generated = block(consumer());
  const result = replaceBlock(original, generated);
  assert.ok(result.startsWith(original));
  assert.equal(replaceBlock(result, generated), result);
  assert.equal(replaceBlock(result + '\nHuman appendix.\n', generated), result + '\nHuman appendix.\n');
  for (const invalid of [begin, end, end + begin, begin + begin + end]) assert.throws(() => replaceBlock(invalid, generated));
});

test('recursive discovery and stale checks follow actual definitions, without a manual inventory', () => {
  const root = mkdtempSync(join(tmpdir(), 'dot-contract-docs-'));
  const bundle = join(root, 'DOT-Repository/DOTs/testing/nested/client');
  mkdirSync(bundle, {recursive: true});
  const path = join(bundle, 'dot.json');
  try {
    writeFileSync(path, JSON.stringify(consumer()));
    writeFileSync(join(bundle, 'README.md'), '# Client\n\nHuman-owned text.\n');
    assert.equal(generate(root), 1);
    assert.equal(generate(root, true), 1);
    assert.match(readFileSync(join(root, 'DOT-Repository/CONTRACT-INTERFACES.md'), 'utf8'), /No provided interface; review required/);
    const changed = consumer();
    changed.connectors[0].selector = '#/paths/~1changed/get';
    writeFileSync(path, JSON.stringify(changed));
    assert.throws(() => generate(root, true), /Stale Contract inventory/);
    generate(root);
    assert.equal(generate(root, true), 1);
    rmSync(join(bundle, 'README.md'));
    assert.throws(() => generate(root), /ENOENT/);
    symlinkSync(path, join(bundle, 'README.md'));
    assert.throws(() => generate(root));
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), changed, 'failed generation must not overwrite the symlink target');
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('product navigation follows release definitions and preserves human text', () => {
  const root = mkdtempSync(join(tmpdir(), 'dot-product-releases-'));
  const product = join(root, 'DOT-Repository/DOTs/testing/client');
  try {
    for (const version of ['1.0.0', '2.0.0']) {
      const bundle = join(product, version);
      mkdirSync(bundle, {recursive: true});
      writeFileSync(join(bundle, 'dot.json'), JSON.stringify({...consumer(), id: `Consumer@${version}`, name: 'Consumer', version}));
      writeFileSync(join(bundle, 'README.md'), '# Release\n');
    }
    assert.equal(generate(root), 2);
    const path = join(product, 'README.md');
    const generated = readFileSync(path, 'utf8');
    assert.match(generated, /1\.0\.0\/dot\.json/);
    assert.match(generated, /2\.0\.0\/README\.md/);
    writeFileSync(path, '# Human introduction\n\n' + generated);
    generate(root);
    assert.ok(readFileSync(path, 'utf8').startsWith('# Human introduction\n'));
    assert.equal(generate(root, true), 2);
    rmSync(join(product, '1.0.0'), {recursive: true});
    assert.throws(() => generate(root, true), /Stale Contract inventory/);
    generate(root);
    assert.doesNotMatch(readFileSync(path, 'utf8'), /1\.0\.0\/dot\.json/);
    rmSync(path);
    const outside = join(root, 'outside.md');
    writeFileSync(outside, 'keep');
    symlinkSync(outside, path);
    assert.throws(() => generate(root), /Symbolic link|regular file/);
    assert.equal(readFileSync(outside, 'utf8'), 'keep');
  } finally { rmSync(root, {recursive: true, force: true}); }
});
