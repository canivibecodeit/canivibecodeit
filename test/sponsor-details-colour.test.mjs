/* The card details page keeps a colour saved on an earlier visit: the script
   runs here against a stub page whose icon loads (or fails) right away. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('../public/js/sponsor-details.js', import.meta.url), 'utf8');

function open({ dataset = {}, tint, iconLoads }) {
  const els = {};
  const el = (id) => (els[id] ??= {
    value: '', textContent: '', style: { setProperty() {} }, listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
  });
  el('sp-tint').value = tint;
  el('sp-url').value = 'https://acme.test';
  const form = {
    dataset: { defaultTint: '#33e667', maxTag: '60', ...dataset },
    addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
  };
  class Image {
    set src(_) { if (iconLoads) this.onload(); else this.onerror(); }
  }
  const document = {
    querySelector: (s) => (s === '[data-sponsor-details]' ? form : null),
    querySelectorAll: () => [],
    getElementById: el,
    // An icon of one solid colour, #0a64c8.
    createElement: () => ({ getContext: () => ({
      drawImage() {},
      getImageData: () => ({ data: Array.from({ length: 256 }, () => [10, 100, 200, 255]).flat() }),
    }) }),
  };
  vm.runInNewContext(code, { document, Image, URL, FormData: class {}, fetch: async () => null, window: {}, console });
  return els;
}

test('a saved colour stays, whether the icon loads or not', () => {
  for (const iconLoads of [true, false]) {
    const els = open({ dataset: { tintSaved: '' }, tint: '#ff00aa', iconLoads });
    assert.equal(els['sp-tint'].value, '#ff00aa');
    els['sp-url'].listeners.change();
    assert.equal(els['sp-tint'].value, '#ff00aa', 'also after the link changes');
  }
});

test('a first visit still takes the colour from the icon', () => {
  assert.equal(open({ tint: '#33e667', iconLoads: true })['sp-tint'].value, '#0a64c8');
  assert.equal(open({ tint: '#33e667', iconLoads: false })['sp-tint'].value, '#33e667');
});
