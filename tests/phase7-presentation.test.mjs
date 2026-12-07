import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { openDialog, closeDialog, isDialogBackdrop } from '../src/lib/native-dialog.ts';

const source = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('native dialog helper opens only connected closed dialogs and restores hidden state', () => {
  const classes = new Set(['hidden']);
  const dialog = {
    open: false,
    isConnected: true,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
  };
  let focused = 0;
  assert.equal(openDialog(dialog, { focus: () => focused++ }), true);
  assert.equal(openDialog(dialog), false);
  assert.equal(focused, 1);
  assert.equal(classes.has('hidden'), false);
  closeDialog(dialog);
  assert.equal(dialog.open, false);
  assert.equal(classes.has('hidden'), true);
  dialog.showModal = () => {
    throw new Error('not available');
  };
  assert.equal(openDialog(dialog), false);
  assert.equal(classes.has('hidden'), true);
});

test('backdrop dismissal excludes clicks on the dialog contents', () => {
  const dialog = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 280, bottom: 600 }) };
  assert.equal(isDialogBackdrop({ target: dialog, clientX: 100, clientY: 100 }, dialog), false);
  assert.equal(isDialogBackdrop({ target: dialog, clientX: 281, clientY: 100 }, dialog), true);
  assert.equal(isDialogBackdrop({ target: {}, clientX: 281, clientY: 100 }, dialog), false);
});

test('CMS dialogs and drawer use native modal semantics and registration does not assert readiness', () => {
  assert.match(source('src/components/dashboard-ui/Modal.astro'), /<dialog\s+id=\{id\}/);
  assert.match(source('src/components/dashboard/MobileNav.astro'), /<dialog\s+id="mobile-nav"/);
  assert.match(source('src/components/dashboard/TopNav.astro'), /aria-controls="mobile-nav"/);
  const registration = source('src/components/forms/RegisterForm.astro');
  assert.match(registration, /Registration confirmed/);
  assert.doesNotMatch(registration, /Workspace ready!/);
  assert.match(registration, /step2Indicator\?\.setAttribute\('aria-current', 'step'\)/);
  assert.doesNotMatch(source('src/layouts/AuthLayout.astro'), /KDPA 2019 Compliant|256-Bit TLS/);
});

test('public navigation isolates background focus and provides an explicit close control', () => {
  const header = source('src/components/layout/Header.astro');
  assert.match(header, /<dialog\s+id="mobile-menu"/);
  assert.match(header, /id="mobile-menu-close"/);
  assert.match(header, /panel\?\.setAttribute\('inert', ''\)/);
  assert.match(header, /panel\?\.removeAttribute\('inert'\)/);
});

test('CMS user menu leaves unrelated Enter, Space and Escape events uncancelled', () => {
  const listeners = new Map();
  const events = (name) => ({
    addEventListener(type, handler) {
      listeners.set(name + ':' + type, handler);
    },
    removeEventListener(type) {
      listeners.delete(name + ':' + type);
    },
  });
  const attributes = new Map([['aria-expanded', 'false']]);
  let focused = '';
  const items = ['first', 'last'].map((name) => ({
    focus() {
      focused = name;
    },
  }));
  const button = {
    ...events('button'),
    getAttribute: (name) => attributes.get(name),
    setAttribute: (name, value) => attributes.set(name, value),
    focus() {
      focused = 'button';
    },
  };
  const dropdown = {
    ...events('dropdown'),
    querySelectorAll: () => items,
    classList: { add() {}, remove() {} },
  };
  const document = {
    ...events('document'),
    readyState: 'complete',
    getElementById: (id) => (id === 'user-menu-button' ? button : dropdown),
  };
  const component = source('src/components/dashboard/UserMenu.astro');
  const script = component.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  runInNewContext(stripTypeScriptTypes(script), { document });
  const key = (target, value, currentTarget) => {
    let prevented = false;
    listeners.get(target + ':keydown')?.({
      key: value,
      currentTarget,
      preventDefault() {
        prevented = true;
      },
    });
    return prevented;
  };

  for (const value of ['Enter', ' ', 'Escape']) assert.equal(key('document', value, {}), false);
  assert.equal(attributes.get('aria-expanded'), 'false');
  assert.equal(key('button', 'Enter', button), false);
  assert.equal(key('button', ' ', button), false);
  listeners.get('button:click')();
  assert.equal(attributes.get('aria-expanded'), 'true');
  assert.equal(focused, 'first');
  assert.equal(key('document', 'Escape', {}), false);
  assert.equal(key('dropdown', 'ArrowDown', dropdown), true);
  assert.equal(focused, 'last');
  assert.equal(key('dropdown', 'Escape', dropdown), true);
  assert.equal(attributes.get('aria-expanded'), 'false');
  assert.equal(focused, 'button');
  assert.equal(key('button', 'ArrowUp', button), true);
  assert.equal(focused, 'last');
  listeners.get('document:astro:before-preparation')();
  assert.equal(listeners.has('button:keydown'), false);
  assert.equal(listeners.has('dropdown:keydown'), false);
});
