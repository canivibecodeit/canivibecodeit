/* What is read out of text from outside: a page's icon link, an uploaded SVG,
   an address, a drafted entry. Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iconHref } from '../src/lib/buildgames-screen.js';

test('the icon link of a page, either attribute first', () => {
  const cases = [
    ['<link rel="icon" href="/a.png">', '/a.png'],
    ['<link href="/a.png" rel="icon">', '/a.png'],
    ["<LINK REL = 'Shortcut Icon'\n type='image/x-icon' HREF = 'a.ico' />", 'a.ico'],
    ['<link rel="apple-touch-icon" sizes="180x180" href="/t.png">', '/t.png'],
    // the first one wins, and an earlier link of another kind is no icon
    ['<link rel="icon" href="/a.png"><link rel="icon" href="/b.png">', '/a.png'],
    ['<link rel="stylesheet" href="/s.css"><link rel="icon" href="/a.png">', '/a.png'],
    ['<link href="/s.css" rel="stylesheet"><link href="/a.png" rel="icon">', '/a.png'],
    ['<link href="/a.png" rel="icon"><link href="/b.png" rel="icon">', '/a.png'],
    // rel first is preferred, also when it comes later in the page
    ['<link href="/a.png" rel="icon"><link rel="icon" href="/b.png">', '/b.png'],
    // the attributes have to stand in one tag
    ['<link rel="icon"><a href="/a.png">', null],
    ['<a href="/a.png"><link rel="icon">', null],
    ['<meta rel="icon" href="/a.png">', null],
    ['<link rel="icon" title="a > b" href="/a.png">', null],
    ['<link rel="icon" href="/a>b.png">', '/a>b.png'],
    // the last one counts inside a tag that names several
    ['<link rel="icon" href="/a.png" data-href="/b.png">', '/b.png'],
    // an address of 1 to 500 characters
    [`<link rel="icon" href="${'a'.repeat(500)}">`, 'a'.repeat(500)],
    [`<link rel="icon" href="${'a'.repeat(501)}">`, null],
    [`<link rel="icon" href="${'a'.repeat(501)}"><link rel="icon" href="/b.png">`, '/b.png'],
    ['<link rel="icon" href="">', null],
    ['<link rel="icon" href="/a.png', null],
    ['<p>no icon</p>', null],
    ['', null],
  ];
  for (const [html, want] of cases) assert.equal(iconHref(html), want, html.slice(0, 120));
});
