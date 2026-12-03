// Use the existing Mermaid toolchain for both diagrams. Puppeteer (shipped by
// Mermaid CLI) prints that SVG plus a schema-derived inventory on one A4 page.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {a4Projection, diagramModels, assertRenderedMembers, a4DiagramPath, diagramPath, modelInventory, root} from './domain-reference.mjs';
import {chapters, loadReference, manifestPath, pagePath, referenceHTML} from './model-reference.mjs';

const pdfPath = 'DOT-Docs/modules/dot-domain/attachments/dot-domain-a4.pdf';
const referencePath = 'DOT-Docs/modules/dot-domain/attachments/dot-domain-reference.pdf';
const svgPaths = ['DOT-Docs/modules/dot-design/images/diagrams/domain-a4.svg',
  'DOT-Docs/modules/dot-design/images/diagrams/domain-complete.svg'];
const inputs = [a4DiagramPath, diagramPath, 'DOT-Docs/scripts/domain-reference.mjs',
  'DOT-Docs/scripts/render-domain-reference.mjs', 'DOT-Docs/mermaid-config.json',
  'DOT-Docs/mermaid-puppeteer-config.json', 'VERSION',
  'DOT-Docs/scripts/model-reference.mjs', 'DOT-Docs/scripts/model-notes-interfaces.mjs',
  'DOT-Docs/scripts/model-notes-runtime.mjs', 'DOT-Docs/scripts/model-notes-composition.mjs',
  manifestPath, ...chapters.map(([key]) => pagePath(key))];
const outputs = [...svgPaths, pdfPath, referencePath];
const receiptPath = resolve(root, 'DOT-Docs/modules/dot-domain/attachments/domain-reference.render.json');
const digest = path => createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex');
const hashes = paths => Object.fromEntries(paths.map(path => [path, digest(path)]));
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

if (process.argv.includes('--check')) {
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  if (JSON.stringify(receipt.inputs) !== JSON.stringify(hashes(inputs))
      || JSON.stringify(receipt.outputs) !== JSON.stringify(hashes(outputs)))
    throw new Error('Domain diagram exports are stale or modified; run task docs:domain:generate.');
  console.log('Mermaid SVG, A4 overview and comprehensive PDF source/output hashes verified.');
} else {
  for (const [index, input] of [a4DiagramPath, diagramPath].entries()) {
    execFileSync('mmdc', ['-i', input, '-o', svgPaths[index], '-c', 'DOT-Docs/mermaid-config.json',
      '-p', 'DOT-Docs/mermaid-puppeteer-config.json', '-b', 'transparent'], {cwd: root, stdio: 'inherit'});
  }
  // Match the normal Antora diagram pipeline before recording export hashes.
  // Mermaid emits dimensionless label rectangles that are not portable SVG.
  execFileSync('perl', ['-0pi', '-e', 's{<rect\\b(?!(?=[^>]*\\bwidth=)(?=[^>]*\\bheight=))[^>]*/>}{}g', ...svgPaths],
    {cwd: root, stdio: 'inherit'});
  const globalModules = execFileSync('npm', ['root', '--global'], {encoding: 'utf8'}).trim();
  const mermaidRequire = createRequire(join(globalModules, '@mermaid-js/mermaid-cli/package.json'));
  const puppeteer = mermaidRequire('puppeteer');
  const browser = await puppeteer.launch(JSON.parse(readFileSync(resolve(root, 'DOT-Docs/mermaid-puppeteer-config.json'))));
  try {
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    await page.setContent(readFileSync(resolve(root, svgPaths[1]), 'utf8'));
    const rendered = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('g.node')].map(node => {
      const name = node.id.match(/classId-(\w+)-\d+$/)?.[1];
      return [name, [...node.querySelectorAll('text')].map(label => label.textContent.trim())];
    })));
    const models = diagramModels();
    assertRenderedMembers(modelInventory().map(name => models.get(name)), rendered);
    console.log('Verified all class fields and enum values in the rendered SVG.');
    const {extra} = a4Projection();
    const inventory = [...extra].filter(([, names]) => names.length).map(([owner, names]) =>
      `<section><h2>${escape(owner)}</h2><p>${names.map(name => `<span>${escape(name)}</span>`).join(' / ')}</p></section>`).join('');
    const version = readFileSync(resolve(root, 'VERSION'), 'utf8').trim();
    const typeCount = modelInventory().length;
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><title>DOT-Domain A4 model overview</title>
      <style>@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{margin:0;color:#0f172a;font:10.5px Arial,Helvetica,sans-serif}
      h1{font-size:22px;line-height:1.1;margin:0 0 5px}header p{margin:0;color:#475569;font-size:11px}
      .diagram{margin:10px 0 7px}.diagram svg{display:block;width:100%;height:auto;max-width:none!important}
      .legend{font-size:10px;color:#334155;margin:0 0 8px}.inventory{display:grid;grid-template-columns:repeat(4,1fr);gap:7px 12px}
      section{break-inside:avoid;border-top:2px solid #cbd5e1;padding-top:3px}h2{font-size:11px;margin:0 0 3px;color:#1d4ed8}
      section p{margin:0;line-height:1.4}section span{white-space:nowrap}footer{margin-top:9px;padding-top:5px;border-top:1px solid #94a3b8;font-size:9px;color:#475569}
      </style><header><h1>DOT-Domain - model overview</h1>
      <p>${escape(version)} | ${typeCount} public types | Core Mermaid relationships and a complete supporting-type inventory</p></header>
      <div class="diagram">${readFileSync(resolve(root, svgPaths[0]), 'utf8')}</div>
      <p class="legend">Diamond: containment | Solid arrow: typed association | Dashed arrow: ID/name reference | Blue: aggregate root | Teal: manifest base</p>
      <div class="inventory">${inventory}</div><footer>All ${typeCount} public model types are represented. Scalars, accessors and validation implementation helpers are omitted.
      Explanations, fields, relationships and examples: dot-domain-reference.pdf and the Antora model reference. Java models and generated schemas are authoritative; resolved execution details/state belong to the CLI.</footer></html>`, {waitUntil: 'load'});
    await page.evaluate(() => document.fonts.ready);
    mkdirSync(dirname(resolve(root, pdfPath)), {recursive: true});
    await page.pdf({path: resolve(root, pdfPath), format: 'A4', landscape: true,
      printBackground: true, preferCSSPageSize: true});
    // Measure examples at the actual portrait content width. Keep a short
    // example together, but let the complete DOT span pages rather than
    // pushing an oversized block onto an otherwise almost empty page.
    await page.setViewport({width: Math.round((210 - 26) * 96 / 25.4), height: 1000});
    await page.emulateMediaType('print');
    await page.setContent(referenceHTML(loadReference(), readFileSync(resolve(root, svgPaths[0]), 'utf8')), {waitUntil: 'load'});
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      const printableHeight = (297 - 32) * 96 / 25.4;
      for (const example of document.querySelectorAll('pre'))
        example.style.breakInside = example.getBoundingClientRect().height <= printableHeight ? 'avoid' : 'auto';
    });
    const overflowing = await page.evaluate(() => [...document.querySelectorAll('table, pre')]
      .filter(element => element.scrollWidth > element.clientWidth + 2).length);
    if (overflowing) throw new Error(`Comprehensive reference has ${overflowing} horizontally overflowing blocks.`);
    await page.pdf({path: resolve(root, referencePath), format: 'A4', printBackground: true, outline: true,
      preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="font:9px Arial;width:100%;text-align:center;color:#526478">DOT-Domain model reference | <span class="pageNumber"></span> / <span class="totalPages"></span></div>'});
  } finally {
    await browser.close();
  }
  writeFileSync(receiptPath, JSON.stringify({inputs: hashes(inputs), outputs: hashes(outputs)}, null, 2) + '\n');
  console.log(`Generated ${pdfPath} and ${referencePath}; use --check for read-only drift verification.`);
}
