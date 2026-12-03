import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../ui-supplemental/js/color-theme.js', import.meta.url), 'utf8');
const key = 'dot-docs-color-theme';

function browser({dark = false, saved, blocked = false, media = true, ready = false, controlMissing = false} = {}) {
  const events = new Map();
  const documentEvents = new Map();
  const root = {dataset: {}};
  const wrapper = {hidden: true};
  const store = new Map(saved === undefined ? [] : [[key, saved]]);
  let mediaChanged;
  let selected;
  const control = {value: '', closest: () => wrapper, addEventListener: (name, action) => {
    assert.equal(name, 'change'); selected = action;
  }};
  const query = {matches: dark, addEventListener: (name, action) => {
    assert.equal(name, 'change'); mediaChanged = action;
  }};
  const storage = {
    getItem: name => store.get(name) ?? null,
    setItem: (name, value) => store.set(name, value),
    removeItem: name => store.delete(name),
  };
  const window = {addEventListener: (name, action) => events.set(name, action)};
  if (media) window.matchMedia = value => {
    assert.equal(value, '(prefers-color-scheme: dark)'); return query;
  };
  Object.defineProperty(window, 'localStorage', {get() {
    if (blocked) throw new Error('Storage disabled');
    return storage;
  }});
  const document = {documentElement: root, readyState: ready ? 'complete' : 'loading',
    getElementById: id => { assert.equal(id, 'color-theme'); return controlMissing ? null : control; },
    addEventListener: (name, action) => documentEvents.set(name, action)};
  runInNewContext(source, {window, document});
  return {root, wrapper, control, store,
    loaded: () => documentEvents.get('DOMContentLoaded')?.(),
    choose(value) { control.value = value; selected(); },
    system(value) { query.matches = value; mediaChanged(); },
    storage(value, eventKey = key) {
      if (value === undefined) store.delete(key); else store.set(key, value);
      events.get('storage')({key: eventKey});
    }};
}

test('the default maps the OS to a visible Light/Dark selection and follows live changes', () => {
  for (const dark of [false, true]) {
    const page = browser({dark});
    assert.equal(page.root.dataset.theme, dark ? 'dark' : 'light');
    assert.equal(page.root.dataset.themePreference, 'system');
    assert.equal(page.wrapper.hidden, true);
    page.loaded();
    assert.equal(page.control.value, dark ? 'dark' : 'light');
    assert.equal(page.wrapper.hidden, false);
    page.system(!dark);
    assert.equal(page.root.dataset.theme, dark ? 'light' : 'dark');
    assert.equal(page.control.value, dark ? 'light' : 'dark');
    assert.equal(page.store.has(key), false, 'displaying the OS theme must not save a manual override');
  }
});

test('manual preferences remain explicit and remembered even when the OS changes', () => {
  for (const saved of ['light', 'dark']) {
    const page = browser({saved, dark: saved !== 'dark', ready: true});
    assert.equal(page.root.dataset.theme, saved);
    assert.equal(page.control.value, saved);
    page.system(saved !== 'dark');
    assert.equal(page.root.dataset.theme, saved);
    page.choose(saved === 'dark' ? 'light' : 'dark');
    assert.equal(page.store.get(key), page.control.value);
    page.system(saved === 'dark');
    assert.equal(page.root.dataset.theme, page.control.value);
    assert.equal(page.store.get(key), page.control.value);
  }
});

test('invalid stored values are never applied as themes', () => {
  for (const saved of ['', 'DARK', 'unknown', '<script>']) {
    const page = browser({saved, dark: true, ready: true});
    assert.equal(page.root.dataset.themePreference, 'system');
    assert.equal(page.root.dataset.theme, 'dark');
    assert.equal(page.control.value, 'dark');
  }
});

test('storage events synchronize other tabs, including clearing a saved preference', () => {
  const page = browser({dark: true, ready: true});
  page.storage('light');
  assert.equal(page.control.value, 'light');
  assert.equal(page.root.dataset.theme, 'light');
  page.storage('dark', 'unrelated-key');
  assert.equal(page.root.dataset.theme, 'light');
  page.storage(undefined, null);
  assert.equal(page.control.value, 'dark');
  assert.equal(page.root.dataset.themePreference, 'system');
  assert.equal(page.root.dataset.theme, 'dark');
  page.system(false);
  assert.equal(page.control.value, 'light');
});

test('denied storage, missing media queries and missing controls remain usable', () => {
  const denied = browser({blocked: true, dark: true, ready: true});
  assert.equal(denied.root.dataset.theme, 'dark');
  denied.choose('light');
  assert.equal(denied.root.dataset.theme, 'light');
  denied.choose('dark');
  denied.system(false);
  assert.equal(denied.root.dataset.theme, 'dark');
  const fallback = browser({media: false, ready: true});
  assert.equal(fallback.root.dataset.theme, 'light');
  fallback.choose('dark');
  assert.equal(fallback.root.dataset.theme, 'dark');
  assert.doesNotThrow(() => browser({controlMissing: true, ready: true}));
});

test('the early script precedes CSS and the selector has a native accessible label', () => {
  const head = readFileSync(new URL('../ui-supplemental/partials/head-styles.hbs', import.meta.url), 'utf8');
  const header = readFileSync(new URL('../ui-supplemental/partials/header.hbs', import.meta.url), 'utf8');
  assert.ok(head.includes('/js/color-theme.js'));
  assert.ok(head.indexOf('/js/color-theme.js') < head.indexOf('<link'));
  assert.match(header, /<label[^>]*for="color-theme"/);
  assert.match(header, /<select id="color-theme">/);
  assert.deepEqual([...header.matchAll(/<option value="([^"]+)">/g)].map(match => match[1]), ['light', 'dark']);
});
