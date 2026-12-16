import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const {selectBookVersions} = require('./book-pdf-extension.cjs');
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// PDF layout must preserve authored shell line boundaries. Joining whitespace
// would hide exactly the --profile / reusable regression this check prevents.
function assertBashLinesSurvivePdf(assembly, pdfText, attributes = {}) {
  const printed = pdfText.replaceAll('\f', '\n').split('\n').map(line => line.trim());
  const blocks = [...assembly.matchAll(/^\[source,bash[^\n]*\]\n----\n([\s\S]*?)^----\s*$/gm)];
  assert.ok(blocks.length, 'no assembled Bash blocks checked');
  let cursor = 0;
  for (const [index, block] of blocks.entries()) {
    for (let line of block[1].split('\n')) {
      for (const [key, value] of Object.entries(attributes)) line = line.replaceAll(`{${key}}`, value);
      if (!(line = line.trim())) continue;
      const found = printed.indexOf(line, cursor);
      assert.notEqual(found, -1, `Bash block ${index + 1} lost a source line in the PDF: ${line}`);
      cursor = found + 1;
    }
  }
  return blocks.length;
}

test('PDF command checks reject layout-added newlines instead of silently joining them', () => {
  const code = '[source,bash]\n----\ndotx validate dot.json --profile reusable\n----\n';
  assert.equal(assertBashLinesSurvivePdf(code, 'dotx validate dot.json --profile reusable\n'), 1);
  assert.throws(() => assertBashLinesSurvivePdf(code, 'dotx validate dot.json --profile\nreusable\n'));
  assert.throws(() => assertBashLinesSurvivePdf(code, 'dotx validate dot.json --profile\freusable\n'));
});

test('only versions that declare the book profile receive separate book exports', () => {
  const current = {version: 'next', nav: {origin: {descriptor: {ext: {assembler: [{profile: 'tutorial-books'}]}}}}};
  const future = {version: '0.5.0', origins: new Set([{descriptor: {ext: {assembler: {profile: 'tutorial-books'}}}}])};
  const old = {version: '0.4.0', origins: new Set([{descriptor: {}}])};
  assert.deepEqual(selectBookVersions([{versions: [current, old, future]}, {versions: [{}]}]), [current, future]);
});

test('the conceptual and practical outlines are separate and reuse the site pages', () => {
  const outline = read('modules/dot-design/partials/books-nav.adoc');
  const roots = [...outline.matchAll(/^\* xref:dot-design:([^[]+)\[/gm)].map(match => match[1]);
  assert.deepEqual(roots, ['dots-for-dummies.adoc', 'dots-in-action.adoc']);
  const lessons = [...outline.matchAll(/^\*\* xref:dot-design:([^[]+)\[/gm)].map(match => match[1]);
  const siteNav = read('modules/dot-design/nav.adoc');
  const siteLessons = [...siteNav.split('** xref:dots-in-action.adoc[')[1].split('\n* ')[0].matchAll(/^\*\*\* xref:([^[]+)\[/gm)].map(match => match[1]);
  assert.deepEqual(lessons, siteLessons);
  assert.ok(!lessons.includes('dots-for-dummies.adoc'), 'the practical book must not repeat the concepts book');
  for (const [page, name] of [['dots-for-dummies.adoc', 'dots-for-dummies'], ['dots-in-action.adoc', 'dots-in-action'], ...lessons.map(page => [page, 'dots-in-action'])]) {
    assert.ok(read(`modules/dot-design/pages/${page}`).includes(`:page-book-pdf: ${name}`));
  }
});

if (process.argv.includes('--check-site')) {
  const site = resolve(process.argv[process.argv.indexOf('--check-site') + 1]);
  const version = read('antora.yml').match(/^version: (.+)$/m)[1];
  const base = resolve(site, 'DOT-Design', version);
  for (const [name, title, page] of [
    ['dots-for-dummies', 'DOTs for Dummies', 'dots-for-dummies'],
    ['dots-in-action', 'DOTs in Action', 'dots-in-action'],
  ]) {
    const pdf = resolve(base, '_exports', `${name}.pdf`);
    assert.ok(existsSync(pdf), `missing book: ${pdf}`);
    assert.equal(readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');
    const text = execFileSync('pdftotext', ['-layout', pdf, '-'], {encoding: 'utf8'});
    assert.ok(text.includes(title), `missing book title: ${title}`);
    assert.ok(!/Unresolved directive|include::|xref:|image::/.test(text), `unresolved AsciiDoc in ${name}`);
    if (name === 'dots-for-dummies') {
      assert.ok(text.includes('What problem do DOTs solve?'));
      assert.ok(!text.includes('Make a private learning workspace'));
    } else {
      for (const phrase of ['Make a private learning workspace', 'Connecting the DOTs', 'Grow the system', 'Check your understanding']) {
        // The practical book has live checkpoints; conceptual self-checks stay in the first book.
        if (phrase === 'Check your understanding') assert.ok(!text.includes(phrase));
        else assert.ok(text.includes(phrase), `missing practical chapter: ${phrase}`);
      }
      assert.ok(!text.includes('What problem do DOTs solve?'), 'duplicated concepts in practical book');
      assert.ok(text.includes('Use the Quick Start CLI'), 'the practical book reuses the released Quick Start CLI');
      assert.ok(!text.includes('Alternative: install the checksummed release binary'), 'the practical book reuses Quick Start installation');
      const assembly = read(`build/assembler/books/DOT-Design/${version}/_exports/${name}.adoc`);
      const attributes = Object.fromEntries([...read('antora.yml').matchAll(/^\s+(dot-cli-[\w-]+): '([^']+)'/gm)]
        .map(match => [match[1], match[2]]));
      attributes['page-component-name'] = read('antora.yml').match(/^name: (.+)$/m)[1];
      attributes['page-component-version'] = version;
      const rawText = execFileSync('pdftotext', ['-raw', pdf, '-'], {encoding: 'utf8'});
      const blocks = assertBashLinesSurvivePdf(assembly, rawText, attributes);
      console.log(`Verified source line boundaries in ${blocks} PDF Bash blocks`);
      const compactLines = value => value.split('\n').map(line => line.trim()).join('\n').trim();
      const physicalPages = rawText.split('\f').map(compactLines);
      const yamlBlocks = [...assembly.matchAll(/^\[source,yaml[^\n]*\]\n----\n([\s\S]*?)^----\s*$/gm)];
      for (const block of yamlBlocks.filter(block => block[1].trim().split('\n').length <= 20)) {
        assert.ok(physicalPages.some(page => page.includes(compactLines(block[1]))),
          `short YAML edit split across PDF pages: ${block[1].trim().split('\n')[0]}`);
      }
      assert.ok(text.includes('Troubleshoot this lab'), 'required recovery must be in the downloaded book');
      const urls = execFileSync('pdfinfo', ['-url', pdf], {encoding: 'utf8'});
      assert.ok(!/Annotation\s+(?!https?:\/\/|mailto:|#)\S+\.pdf\b/.test(urls), 'unsupplied sibling PDF link');
      assert.ok(urls.includes(`/DOT-Design/${version}/dot-design/guided-demo.html`), 'optional demo must link to version-aware HTML');
    }
    const html = readFileSync(resolve(base, 'dot-design', `${page}.html`), 'utf8');
    const header = html.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? '';
    assert.ok(header.includes(`/_exports/${name}.pdf`), `missing header book download on ${page}`);
    assert.ok(header.includes('Download book PDF'));
    console.log(`Verified separate book and download link: ${title}`);
  }
  const alias = readFileSync(resolve(base, 'dot-design', 'dot-design-101.html'), 'utf8');
  assert.ok(alias.includes('dots-for-dummies.html'), 'old URL must redirect to renamed introduction');
  assert.ok(readFileSync(resolve(base, 'dot-design', 'zero-to-hero.html'), 'utf8').includes('dots-in-action.html'), 'old tutorial URL must redirect to practical book');
}
