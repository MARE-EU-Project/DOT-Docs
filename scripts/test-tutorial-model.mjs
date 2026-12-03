import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const intro = read('DOT-Docs/modules/dot-design/pages/dots-for-dummies.adoc');
const authoring = read('DOT-Docs/modules/dot-design/pages/tutorial-authoring.adoc');
const readme = read('DOT-Domain/README.md');
const generated = readme.split('<!-- BEGIN GENERATED DOT EXAMPLE -->')[1]
  .split('<!-- END GENERATED DOT EXAMPLE -->')[0];
const example = JSON.parse(generated.match(/```json\n([\s\S]*?)\n```/)[1]);

function taggedJSON(text, tag) {
  const start = `// tag::${tag}[]`;
  const end = `// end::${tag}[]`;
  assert.equal(text.split(start).length, 2, `one opening tag: ${tag}`);
  assert.equal(text.split(end).length, 2, `one closing tag: ${tag}`);
  const section = text.split(start)[1].split(end)[0];
  assert.match(section, /\[source,json\]\n----\n/);
  return JSON.parse(section.match(/\[source,json\]\n----\n([\s\S]*?)\n----/)[1]);
}

test('introductory fragments reuse the generated canonical example, including exact interface bindings', () => {
  assert.deepEqual(taggedJSON(intro, 'identity-example'), {
    id: example.id, name: example.name, version: example.version, skills: example.skills,
  });
  const service = example.runtimes[0].deployments[0].services[0];
  assert.deepEqual(taggedJSON(intro, 'binding-example'), {
    id: service.id, ports: service.ports, contracts: service.contracts,
    connectorBindings: service.connectorBindings,
  });
  assert.deepEqual(taggedJSON(authoring, 'tutorial-connector-example'), example.connectors[0]);
  assert.ok(intro.includes('include::page$tutorial-authoring.adoc[tag=tutorial-connector-example]'));
  assert.ok(intro.includes('include::partial$domain-overview-diagram.adoc[]'));
});

test('the tutorial links its standalone introduction and retains the complete model reference route', () => {
  const navigation = read('DOT-Docs/modules/dot-design/nav.adoc');
  const children = navigation.split('** xref:dots-in-action.adoc[')[1].split('\n* ')[0];
  const pages = [...children.matchAll(/^\*\*\* xref:([^[]+)\[/gm)].map(match => match[1]);
  assert.ok(navigation.includes('* xref:dots-for-dummies.adoc[DOTs for Dummies]'));
  assert.ok(navigation.indexOf('xref:quick-start.adoc[') < navigation.indexOf('xref:dots-for-dummies.adoc['));
  assert.equal(pages[0], 'tutorial-first-dot.adoc');
  const landing = read('DOT-Docs/modules/dot-design/pages/dots-in-action.adoc');
  assert.ok(landing.includes('xref:dots-for-dummies.adoc['));
  assert.ok(intro.includes('xref:dot-domain:model-reference.adoc['));
  assert.ok(intro.includes('xref:dot-domain:model-identity.adoc#model-Dot['));
});

test('missing, duplicated and invalid JSON excerpts cannot pass the example guard', () => {
  for (const text of [intro.replace('// end::identity-example[]', ''),
    intro + '\n// tag::identity-example[]', intro.replace('"Metrics-Scraping"', 'NOT_JSON')]) {
    assert.throws(() => taggedJSON(text, 'identity-example'));
  }
});

test('the catalogue has a registered top-level navigation group and shared procedure links', () => {
  const descriptor = read('DOT-Docs/antora.yml');
  for (const module of ['dot-design', 'dot-domain', 'dot-cli', 'dot-repository']) {
    assert.ok(descriptor.includes(`  - modules/${module}/nav.adoc`));
  }
  const navigation = read('DOT-Docs/modules/dot-repository/nav.adoc');
  assert.ok(navigation.startsWith('.DOT-Repository\n'));
  assert.ok(navigation.includes('xref:index.adoc['));
  const catalogue = read('DOT-Docs/modules/dot-repository/pages/index.adoc');
  assert.ok(catalogue.includes('xref:dot-design:catalogue-versioning.adoc['));
  assert.ok(catalogue.includes('xref:dot-cli:composition-authoring.adoc['));
  assert.ok(read('DOT-Docs/modules/dot-repository/pages/index.adoc').includes('dotx validate .'));
});
