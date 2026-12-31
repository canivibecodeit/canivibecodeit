/* What is read out of text from outside: a page's icon link, an uploaded SVG,
   an address, a drafted entry. Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iconHref } from '../src/lib/buildgames-screen.js';
import { isPrivateUrl } from '../src/lib/private-paths.js';
import { ICON_ERRORS, svgProblem } from '../src/lib/sponsor-icon.js';
import { draftEntry } from '../src/lib/submissions.js';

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

test('an svg: comments and url()', () => {
  const svg = (inner) => svgProblem(`<svg>${inner}</svg>`);
  for (const ok of ['', '<!-- <script> -->', '<!-- a --><!-- url(b) -->', '<g fill="url(#a)"/>', '<g fill="URL(#a)"/>', '<g style="fill:url( \'#a\' )"/>', "<g fill='Url(\"#a\")'/>", '<!--->-->', 'url(']) {
    assert.equal(svg(ok), null, ok);
  }
  for (const [bad, why] of [
    ['<!-- a --><script/>', 'svgScript'],
    ['<!-- a <script/>', 'svgScript'],
    ['<!--><script/>', 'svgScript'],
    ['<g fill="url(a.svg#b)"/>', 'svgExternal'],
    ['<g fill="URL(a.svg#b)"/>', 'svgExternal'],
    ['<g fill="url()"/>', 'svgExternal'],
    ['<g style="fill:url(\'https://a.example/b\')"/>', 'svgExternal'],
    ['<g style="fill:URL( \'https://a.example/b\' )"/>', 'svgExternal'],
    ['<g style="fill:url(\'#a)"/>', 'svgExternal'],
    ['<g fill="url(#a)"/><g fill="url(b)"/>', 'svgExternal'],
  ]) {
    assert.equal(svg(bad), ICON_ERRORS[why], bad);
  }
});

test('an svg: a comment mark inside CDATA or <? ?> is plain text', () => {
  const svg = (inner) => svgProblem(`<svg>${inner}</svg>`);
  for (const block of ['<style><![CDATA[ .a{fill:#fff} <!-- ]]></style>', '<?note <!-- ?>', '<style><![CDATA[ <? ]]></style>', '<!-- <![CDATA[ <? -->']) {
    assert.equal(svg(`${block}<g fill="url(#a)"/><!-- b -->`), null, block);
    assert.equal(svg(`${block}<g fill="url(b)"/><!-- b -->`), ICON_ERRORS.svgExternal, block);
    assert.equal(svg(`${block}<!-- <script/> --><g/>`), null, block);
  }
});

test('an svg: every href is a fragment, also one written as text', () => {
  const svg = (inner) => svgProblem(`<svg>${inner}</svg>`);
  for (const ok of ['<use href="#a"/>', "<use xlink:href = ' #a'/>", '<title>href</title><use href="#a"/>', '<title>href="#a"</title>']) {
    assert.equal(svg(ok), null, ok);
  }
  for (const bad of ['<use href="a.svg#b"/>', '<use href=""/>', '<title>href="b"</title>', "<title>href='#a</title><use href=\"b\"/><title>'</title>"]) {
    assert.equal(svg(bad), ICON_ERRORS.svgExternal, bad);
  }
});

test('a token in the query or the hash makes an address private', () => {
  for (const url of ['/a?token=x', '/a#token=x', '/a?b=1?token=x', '/a?b=1#c&token=x', 'https://a.example/?TOKEN=x', 'a line?\n/a?token=x']) {
    assert.equal(isPrivateUrl(url), true, url);
  }
  for (const url of ['/a', '/token=x', '/a?token', '/a?b=1#c']) assert.equal(isPrivateUrl(url), false, url);
});

test('a drafted entry is found with and without a code block', async (t) => {
  const key = process.env.OPENROUTER_API_KEY;
  const { fetch } = globalThis;
  t.after(() => {
    globalThis.fetch = fetch;
    if (key === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = key;
  });
  process.env.OPENROUTER_API_KEY = 'made-up';
  let content;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
  const draft = () => draftEntry({ name: 'A', url: 'https://a.example/', take: '', slug: 'a' });

  for (content of ['{"reject":"no"}', '```json\n{"reject":"no"}\n```', 'Here: ```\n{"reject":"no"}``` {"x":1}', '```json {"reject":"no"}']) {
    assert.deepEqual(await draft(), { reject: 'no' }, content);
  }
});
