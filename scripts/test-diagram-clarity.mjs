import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';

const diagram = name => readFileSync(new URL(`../modules/dot-design/attachments/diagrams/${name}.mmd`, import.meta.url), 'utf8');
const theme = JSON.parse(readFileSync(new URL('../mermaid-config.json', import.meta.url), 'utf8'));
const colours = new Set(Object.values(theme.themeVariables).filter(value => /^#[\da-f]{6}$/i.test(value)));
// Outcome nodes retain distinct success/failure families across all diagrams.
for (const colour of ['#e6f4ea', '#2f7d45', '#173c23', '#fdecec', '#b84242', '#5b1f1f']) colours.add(colour);

function checkStyle(source) {
  assert.doesNotMatch(source, /["']?(?:theme|themeCSS|fontFamily|fontSize)["']?\s*:/,
    'diagram-local theme and font overrides bypass the shared rendering theme');
  assert.doesNotMatch(source, /==>/, 'use the shared normal arrow weight');
  for (const colour of source.match(/#[\da-f]{6}\b/ig) || [])
    assert.ok(colours.has(colour.toLowerCase()), `colour outside the shared diagram palette: ${colour}`);
  for (const [, width] of source.matchAll(/stroke-width:([^,;\s]+)/g))
    assert.equal(width, '1.5px', 'node outlines use the shared line weight');
}

test('all Mermaid sources share the rendering theme, palette and normal line weight', () => {
  assert.match(theme.themeCSS, /edgeLabel rect.*opacity: 1/);
  assert.match(theme.themeCSS, /edge-thickness-normal.*stroke-width: 1\.5px/);
  for (const file of readdirSync(new URL('../modules/dot-design/attachments/diagrams/', import.meta.url)))
    if (file.endsWith('.mmd')) checkStyle(diagram(file.slice(0, -4)));
});

test('local font overrides, foreign colours and thick arrows fail the diagram style guard', () => {
  for (const invalid of ['%%{init: {"fontFamily": "Comic Sans MS"}}%%\nflowchart LR\n A --> B',
    'flowchart LR\n A ==> B', 'flowchart LR\n classDef local fill:#123456;',
    'flowchart LR\n classDef local stroke-width:4px;'])
    assert.throws(() => checkStyle(invalid));
});
const overview = diagram('dot-domain-overview');
const context = diagram('dot-system-context');
// Committed Java-generated output keeps publication checks independent of
// private catalogue checkouts. This is a presentation check, not a model parser.
const java = readFileSync(new URL('../modules/ROOT/attachments/dot-domain.class-diagram.puml', import.meta.url), 'utf8');
const publicTypes = new Set([...java.matchAll(/^\s*(?:abstract class|class|enum) "([^"]+)" as /gm)].map(match => match[1]));

function checkOverview(source) {
  const classes = [...source.matchAll(/^  class (\w+)/gm)].map(match => match[1]);
  assert.ok(classes.length > 0 && classes.length <= 12, 'the introductory model view stays within twelve concepts');
  assert.equal(new Set(classes).size, classes.length, 'do not repeat classes');
  for (const name of classes) assert.ok(publicTypes.has(name), `unknown Java model type: ${name}`);
  for (const relation of ['Vertex ..> Dot : references', 'Edge ..> Vertex : from / to', 'Edge *-- Channel : channels',
    'Dot *-- Connector : connectors', 'Channel ..> Connector : selects endpoints',
    'Dot --> Contract : declares', 'Connector ..> Contract : selects operation',
    'Runtime *-- Deployment : alternatives', 'Deployment *-- Manifest : manifest'])
    assert.ok(source.includes(relation), `missing introductory relationship: ${relation}`);
  assert.doesNotMatch(source, /^ *Vertex [^\n]+ Connector :/m,
    'Vertices reuse all DOT Connectors rather than declaring or selecting a duplicate list');
  assert.doesNotMatch(source, /^    (?:id|name|version|payload|type|source|dotId|dotVersion|from|to)\s*$/m,
    'field inventories belong in the generated reference, not this overview');
}

function checkContext(source) {
  const nodes = [...source.matchAll(/^  (\w+)\[/gm)].map(match => match[1]);
  assert.ok(nodes.length > 0 && nodes.length <= 7, 'the system overview stays within seven concepts');
  for (const relation of ['Dot --> CLI', 'Composition --> CLI',
    'CLI -->|deploy one| Runtime', 'Runtime -->|verify separately| Evidence'])
    assert.ok(source.includes(relation), `missing definition/execution/evidence boundary: ${relation}`);
}

test('introductory diagrams remain small and distinguish definitions from live evidence', () => {
  checkOverview(overview);
  checkContext(context);
});

test('unknown classes, extra detail and lost reference semantics fail the overview guard', () => {
  for (const invalid of [overview.replace('class Connector', 'class InventedModel'),
    overview + '\n  class Metadata\n  class Version\n', overview + '\n    payload\n',
    overview.replace('Vertex ..> Dot : references', 'Vertex *-- Dot : embeds'),
    overview + '\n  Vertex ..> Connector : selects IDs\n',
    overview + '\n  Vertex *-- Connector : copies definitions\n'])
    assert.throws(() => checkOverview(invalid));
});

test('clutter and conflating valid declarations with live success fail the context guard', () => {
  assert.throws(() => checkContext(context + '\n  Extra["extra"]\n'));
  assert.throws(() => checkContext(context.replace('Runtime -->|verify separately| Evidence', 'Dot --> Evidence')));
});
