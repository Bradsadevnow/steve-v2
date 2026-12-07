/**
 * Tests for the web_search edge explorer (server/tools/web-search.mjs).
 * The OpenAI Responses call is faked through an injected transport, so there is
 * no network and no spend, like the rest of the suite.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webSearch, parseResponse } from '../server/tools/web-search.mjs';

// A Responses-API-shaped payload with text and URL citations.
function fakePayload() {
  return {
    output: [
      {
        content: [
          {
            text: 'The home team won 3-1.',
            annotations: [
              { url: 'https://example.com/report', title: 'Match report' },
              { url: 'https://example.com/report', title: 'dup should be dropped' },
              { url: 'https://scores.example/g', title: 'Box score' },
            ],
          },
        ],
      },
    ],
  };
}

const fakeConfig = { apiKey: 'test', chatModel: 'test-model' };

test('parseResponse pulls the summary and de-duplicated links', () => {
  const { summary, links } = parseResponse(fakePayload());
  assert.ok(summary.includes('3-1'));
  assert.equal(links.length, 2);
  assert.equal(links[0].url, 'https://example.com/report');
});

test('webSearch returns attributed, shaped data from the faked transport', async () => {
  let sentBody = null;
  const transport = async (body) => { sentBody = body; return fakePayload(); };
  const r = await webSearch('who won the game', { transport, config: fakeConfig });
  assert.equal(r.source, 'web');
  assert.equal(r.query, 'who won the game');
  assert.ok(r.summary.includes('3-1'));
  assert.equal(r.links.length, 2);
  // it asked for the web_search tool and did not persist the exchange
  assert.ok(sentBody.tools.some((t) => t.type === 'web_search'));
  assert.equal(sentBody.store, false);
});

test('webSearch without an API key refuses rather than calling out', async () => {
  await assert.rejects(webSearch('anything', { config: null }), /STEVE_OPENAI_API_KEY/);
});

test('a summary is capped so a huge page cannot flood the prompt', () => {
  const huge = { output: [{ content: [{ text: 'x'.repeat(5000) }] }] };
  const { summary } = parseResponse(huge);
  assert.ok(summary.length <= 2001); // 2000 + the ellipsis
});

test('an empty or unknown payload parses to an empty result, not a throw', () => {
  assert.deepEqual(parseResponse({}), { summary: '', links: [] });
  assert.deepEqual(parseResponse(null), { summary: '', links: [] });
});

// ---- Wikimedia Commons pictures (server/tools/wikimedia.mjs) ---------------
test('commonsImage asks Commons for a bitmap and returns a credited thumbnail', async () => {
  const { commonsImage } = await import('../server/tools/wikimedia.mjs');
  let asked;
  const picture = await commonsImage('  red panda  ', { transport: async (params) => {
    asked = params;
    return { query: { pages: {
      2: { index: 2, title: 'File:Second.jpg', imageinfo: [{ mime: 'image/jpeg', thumburl: 'https://upload.wikimedia.org/b.jpg', extmetadata: {} }] },
      1: { index: 1, title: 'File:Red panda &amp; bamboo.JPG', imageinfo: [{ mime: 'image/jpeg', thumburl: 'https://upload.wikimedia.org/a.jpg',
        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Red_panda.JPG',
        extmetadata: { Artist: { value: '<span>Pat <b>Lens</b></span>' }, LicenseShortName: { value: 'CC BY 2.0' }, ImageDescription: { value: '<p>Eating&nbsp;bamboo</p>' } } }] },
    } } };
  } });
  assert.equal(asked.gsrsearch, 'red panda filetype:bitmap');
  assert.equal(asked.gsrnamespace, '6');
  assert.equal(picture.thumb, 'https://upload.wikimedia.org/a.jpg', 'the best-ranked result wins');
  assert.equal(picture.title, 'Red panda & bamboo');
  assert.equal(picture.author, 'Pat Lens');
  assert.equal(picture.license, 'CC BY 2.0');
  assert.equal(picture.description, 'Eating bamboo');
});

test('pickPicture only passes on pictures hosted by Wikimedia, and gives up cleanly', async () => {
  const { pickPicture, commonsImage } = await import('../server/tools/wikimedia.mjs');
  const page = (mime, thumburl, page = 'https://commons.wikimedia.org/wiki/x') => ({ index: 1, title: 'File:x.jpg', imageinfo: [{ mime, thumburl, descriptionurl: page, extmetadata: {} }] });
  assert.equal(pickPicture({ query: { pages: { 1: page('image/jpeg', 'https://evil.example/x.jpg') } } }), null);
  assert.equal(pickPicture({ query: { pages: { 1: page('image/jpeg', 'http://upload.wikimedia.org/x.jpg') } } }), null, 'https only');
  assert.equal(pickPicture({ query: { pages: { 1: page('video/webm', 'https://upload.wikimedia.org/x.webm') } } }), null);
  assert.equal(pickPicture({ query: { pages: { 1: page('image/png', 'https://upload.wikimedia.org/x.png', 'https://evil.example/p') } } }).page, null);
  assert.equal(pickPicture({ query: { pages: { 1: page('image/jpeg', 'https://thumb.wikimedia.org/a/x.jpg?utm_source=commons') } } }).thumb,
    'https://thumb.wikimedia.org/a/x.jpg?utm_source=commons', 'the newer thumbnail host is allowed');
  assert.equal(pickPicture({}), null);
  assert.equal(await commonsImage('   ', { transport: async () => { throw new Error('should not be called'); } }), null);
});

test('the search asks for short factual notes so Steve answers in his own voice', async () => {
  const { webSearch } = await import('../server/tools/web-search.mjs');
  let body;
  await webSearch('capybaras', { config: { apiKey: 'k', chatModel: 'm' }, transport: async (b) => { body = b; return { output: [] }; } });
  assert.match(body.input, /Search the web for: capybaras/);
  assert.match(body.input, /3 to 6 short factual notes/);
  assert.match(body.input, /Today is \d{4}-\d{2}-\d{2}/);
});
