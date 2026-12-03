import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile, mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// Reuse the browser already required by the Mermaid documentation toolchain.
const globalModules = execFileSync('npm', ['root', '--global'], {encoding: 'utf8'}).trim();
const require = createRequire(join(globalModules, '@mermaid-js/mermaid-cli/package.json'));
const puppeteer = require('puppeteer');
const site = fileURLToPath(new URL('../build/site/', import.meta.url));
const screenshots = fileURLToPath(new URL('../build/theme-check/', import.meta.url));
const descriptor = await readFile(new URL('../antora.yml', import.meta.url), 'utf8');
const component = descriptor.match(/^name: ([^\s]+)$/m)[1];
const version = descriptor.match(/^version: ([^\s]+)$/m)[1];
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2'};
const server = createServer(async (request, response) => {
  try {
    const path = resolve(site, `.${decodeURIComponent(new URL(request.url, 'http://localhost').pathname)}`);
    if (relative(site, path).startsWith('..') || !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(403).end(); return;
    }
    const content = await readFile(path);
    response.writeHead(200, {'Content-Type': mime[extname(path)] || 'application/octet-stream'});
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch { response.writeHead(404).end(); }
});
await new Promise((accept, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', accept); });
let browser;
try {
  browser = await puppeteer.launch({args: ['--no-sandbox', '--disable-setuid-sandbox']});
  await mkdir(screenshots, {recursive: true});
  const base = `http://127.0.0.1:${server.address().port}/${component}/${version}`;
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const scheme = (target, value) => target.emulateMediaFeatures([{name: 'prefers-color-scheme', value}]);
  const theme = (target, value) => target.waitForFunction(value => document.documentElement.dataset.theme === value, {}, value);
  const visit = (target, path) => target.goto(`${base}/${path}`, {waitUntil: 'networkidle0', timeout: 15000});

  const navigationLayout = async (label) => {
    const expand = async (active) => page.evaluate(active => {
      for (const button of document.querySelectorAll('.nav-menu .nav-item-toggle')) {
        if (button.parentElement.classList.contains('is-active') !== active) button.click();
      }
    }, active);
    const footerAtBottom = async () => {
      const bounds = await page.$eval('.nav-panel-explore .context', element => {
        const box = element.getBoundingClientRect();
        return {bottom: box.bottom, top: box.top, height: box.height, viewport: innerHeight};
      });
      assert.ok(bounds.height > 0 && Math.abs(bounds.bottom - bounds.viewport) <= 1,
        `${label}: version row must stay at viewport bottom: ${JSON.stringify(bounds)}`);
    };
    await expand(false);
    await footerAtBottom();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await footerAtBottom();
    await expand(true);
    assert.ok(await page.$eval('.nav-panel-menu', element => element.scrollHeight > element.clientHeight),
      `${label}: expanded menu should scroll independently`);
    await page.$eval('.nav-panel-menu', element => { element.scrollTop = element.scrollHeight; });
    await footerAtBottom();
    assert.ok(await page.$eval('.nav-panel-menu', element => element.scrollTop > 0));
    await page.click('.nav-panel-explore .context');
    await page.waitForSelector('.nav-panel-explore.is-active');
    await footerAtBottom();
    assert.ok(await page.evaluate(() => {
      const list = document.querySelector('.nav-panel-explore .components').getBoundingClientRect();
      const bar = document.querySelector('.nav-panel-explore .context').getBoundingClientRect();
      return list.height > 0 && list.bottom <= bar.top + 1 && list.top >= 0;
    }), `${label}: versions must open above the fixed row`);
    await page.screenshot({path: join(screenshots, `navigation-${label}-versions.png`)});
    await page.click('.nav-panel-explore .context');
    await expand(false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await footerAtBottom();
    await page.screenshot({path: join(screenshots, `navigation-${label}.png`)});
  };

  const contrast = async () => {
    const samples = await page.evaluate(() => {
      const visible = element => element.getClientRects().length && element.textContent.trim();
      const selectors = ['body', '.doc h1', '.doc p', '.doc a', '.doc p code', '.nav-menu .nav-text',
        '.toc-menu', '.doc .title', '.doc pre code', '.doc pre code span', '.diagram-toolbar button'];
      return selectors.flatMap(selector => [...document.querySelectorAll(selector)].filter(visible).map(element => {
        let background = element;
        while (background.parentElement && getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)') background = background.parentElement;
        return {selector, foreground: getComputedStyle(element).color, background: getComputedStyle(background).backgroundColor};
      }));
    });
    const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number)
      .map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    assert.ok(samples.length > 10);
    for (const sample of samples) {
      const values = [luminance(sample.foreground), luminance(sample.background)].sort((a, b) => b - a);
      const ratio = (values[0] + 0.05) / (values[1] + 0.05);
      assert.ok(ratio >= 4.5, `${sample.selector}: contrast ${ratio.toFixed(2)} (${sample.foreground} on ${sample.background})`);
    }
  };

  await page.setViewport({width: 1440, height: 1050});
  await scheme(page, 'dark');
  await visit(page, 'dot-design/dots-for-dummies.html');
  await theme(page, 'dark');
  await page.waitForSelector('.hljs-string');
  assert.equal(await page.$eval('#color-theme', element => element.value), 'dark');
  assert.equal(await page.evaluate(() => localStorage.getItem('dot-docs-color-theme')), null);
  assert.deepEqual(await page.$$eval('#color-theme option', elements => elements.map(element => element.value)), ['light', 'dark']);
  assert.equal(await page.$$eval('#color-theme', elements => elements.length), 1);
  const conceptSections = await page.evaluate(() => {
    const headings = [...document.querySelectorAll('.doc h2')].map(heading => heading.id);
    return {
      menu: [...document.querySelectorAll('.toc.sidebar a')]
        .map(link => new URL(link.href).hash.slice(1)).filter(id => headings.includes(id)),
      headings,
      navigation: [...document.querySelectorAll('.nav-link')]
        .filter(link => link.textContent.trim() === 'DOTs for Dummies').length,
    };
  });
  assert.equal(conceptSections.navigation, 1, 'concept guide has one sidebar entry');
  assert.deepEqual(conceptSections.menu, conceptSections.headings, 'in-page contents must cover each concept section once');
  await page.click('.toc.sidebar a[href$="#_check_your_understanding"]');
  await page.waitForFunction(() => {
    const box = document.getElementById('_check_your_understanding').getBoundingClientRect();
    return box.top < innerHeight && box.bottom > 0;
  });
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'true');
  await visit(page, 'dot-design/dots-for-dummies.html');
  await theme(page, 'dark');
  const expanded = await page.evaluate(() => ({
    main: document.querySelector('main').getBoundingClientRect().left,
    nav: document.querySelector('.nav').getBoundingClientRect().top,
    header: document.querySelector('header.header').getBoundingClientRect().bottom,
  }));
  assert.ok(Math.abs(expanded.nav - expanded.header) <= 1, 'sidebar must meet the header without a toolbar-height gap');
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'true');
  await page.click('.nav-toggle');
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'false');
  assert.equal(await page.$eval('.nav-container', element => getComputedStyle(element).display), 'none');
  assert.ok(await page.$eval('main', (element, previous) => element.getBoundingClientRect().left < previous, expanded.main));
  await page.screenshot({path: join(screenshots, 'desktop-navigation-collapsed.png')});
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'true');
  assert.equal(await page.$eval('main', element => element.getBoundingClientRect().left), expanded.main);
  await navigationLayout('desktop-dark');
  await contrast();
  await page.screenshot({path: join(screenshots, 'dark.png')});
  await page.select('#color-theme', 'light');
  await theme(page, 'light');
  await page.setViewport({width: 1024, height: 600});
  await navigationLayout('desktop-light-short');
  await page.setViewport({width: 1440, height: 1050});
  await contrast();
  await page.screenshot({path: join(screenshots, 'light.png')});
  await page.reload({waitUntil: 'networkidle0'});
  await theme(page, 'light');
  await visit(page, 'dot-repository/index.html');
  await theme(page, 'light');
  await scheme(page, 'light');
  await scheme(page, 'dark');
  await theme(page, 'light');
  const peer = await browser.newPage();
  await scheme(peer, 'dark');
  await visit(peer, 'dot-repository/index.html');
  await page.select('#color-theme', 'light');
  await theme(peer, 'light');
  await peer.select('#color-theme', 'dark');
  await theme(page, 'dark');
  await peer.evaluate(() => localStorage.removeItem('dot-docs-color-theme'));
  await page.waitForFunction(() => document.documentElement.dataset.themePreference === 'system');
  await theme(page, 'dark');
  assert.equal(await page.$eval('#color-theme', element => element.value), 'dark');
  await peer.close();
  await scheme(page, 'light');
  await theme(page, 'light');
  assert.equal(await page.$eval('#color-theme', element => element.value), 'light');
  await scheme(page, 'dark');
  await theme(page, 'dark');
  assert.equal(await page.$eval('#color-theme', element => element.value), 'dark');

  await page.setViewport({width: 320, height: 800});
  await scheme(page, 'light');
  await theme(page, 'light');
  await page.focus('#color-theme');
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await theme(page, 'dark');
  assert.equal(await page.$eval('#color-theme', element => element.value), 'dark');
  assert.equal(await page.evaluate(() => localStorage.getItem('dot-docs-color-theme')), 'dark');
  assert.ok(await page.$eval('#color-theme', element => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.left >= 0 && box.right <= innerWidth;
  }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path: join(screenshots, 'mobile.png')});
  await page.click('.nav-toggle');
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'true');
  await page.waitForFunction(() => {
    const box = document.querySelector('.nav').getBoundingClientRect();
    return box.width > 0 && box.left >= 0;
  });
  await navigationLayout('mobile');
  await contrast();
  await page.screenshot({path: join(screenshots, 'mobile-navigation.png')});
  await page.click('.nav-toggle');
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'false');
  await page.setViewport({width: 1440, height: 1050});
  await page.waitForFunction(() => document.querySelector('.nav-toggle').getAttribute('aria-expanded') === 'true');
  assert.equal(await page.$eval('.nav-toggle', element => element.getAttribute('aria-expanded')), 'true');
  await page.setViewport({width: 320, height: 800});
  await page.waitForFunction(() => document.querySelector('.nav-toggle').getAttribute('aria-expanded') === 'false');
  await visit(page, 'dot-design/dots-for-dummies.html');
  await page.click('.nav-toggle');
  await page.evaluate(() => {
    const link = document.querySelector('a.nav-link[href$="architecture.html"]');
    for (let item = link.parentElement; item; item = item.parentElement) {
      if (item.classList?.contains('nav-item') && !item.classList.contains('is-active')) {
        item.querySelector(':scope > .nav-item-toggle')?.click();
      }
    }
  });
  await page.focus('a.nav-link[href$="architecture.html"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.pathname.endsWith('/architecture.html') &&
    document.querySelector('.nav-toggle').getAttribute('aria-expanded') === 'false');
  await page.click('.navbar-burger');
  assert.equal(await page.$eval('.navbar-burger', element => element.getAttribute('aria-expanded')), 'true');
  await page.click('.navbar-burger');

  await page.emulateMediaType('print');
  assert.equal(await page.$eval('body', element => getComputedStyle(element).backgroundColor), 'rgb(255, 255, 255)');
  assert.equal(await page.$eval('.theme-control', element => getComputedStyle(element).display), 'none');
  await page.emulateMediaType('screen');

  const restricted = await browser.createBrowserContext();
  const denied = await restricted.newPage();
  await denied.evaluateOnNewDocument(() => Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('Blocked', 'SecurityError'); }}));
  await scheme(denied, 'dark');
  await visit(denied, 'dot-design/index.html');
  await theme(denied, 'dark');
  await denied.select('#color-theme', 'light');
  await theme(denied, 'light');
  await restricted.close();

  const noScript = await browser.createBrowserContext();
  const fallback = await noScript.newPage();
  await fallback.setJavaScriptEnabled(false);
  await visit(fallback, 'dot-design/index.html');
  assert.equal(await fallback.$eval('.theme-control', element => getComputedStyle(element).display), 'none');
  assert.equal(await fallback.$eval('body', element => getComputedStyle(element).backgroundColor), 'rgb(255, 255, 255)');
  await noScript.close();
  await page.setViewport({width: 1440, height: 1050});
  for (const route of ['dot-design/quick-start.html', 'dot-design/first-composition.html', 'dot-cli/index.html']) {
    await visit(page, route);
    assert.equal(await page.$$eval('nav.pagination', elements => elements.length), 0,
      `${route}: explicit task transitions must not compete with sidebar-order pagination`);
    await page.screenshot({path: join(screenshots, route.replaceAll('/', '-').replace('.html', '.png'))});
  }
  await visit(page, 'dot-design/first-composition.html');
  const compositionCommands = await page.$$eval('pre', elements => elements.map(element => element.textContent).join('\n'));
  assert.ok(compositionCommands.includes('GRAPH=node-exporter-prometheus-monitoring'));
  assert.ok(!compositionCommands.includes('git clone '), 'normal composition use must not require a clone');
  await visit(page, 'dot-cli/index.html');
  for (const id of ['install-with-go', 'matching-catalogue-commit', '_inspect_deployment_choices',
    '_understand_validation_failures', 'next-configuration-and-ownership', '_recover_from_a_composition_runtime_failure']) {
    assert.ok(await page.evaluate(id => Boolean(document.getElementById(id)), id), `preserved incoming connector: ${id}`);
  }
  assert.deepEqual(errors, []);
  console.log('Theme browser checks passed: OS changes, saved/manual choices, reload/navigation, tab sync, keyboard/mobile, contrast, print, blocked storage and no-JavaScript fallback.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
