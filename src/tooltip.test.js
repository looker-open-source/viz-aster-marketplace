// © 2019 Google LLC.  All rights reserved.
//
// This software is subject to the Google Cloud Terms of Service, as
// modified by the "General Software Terms" of the Google Cloud Service Specific Terms, available at: https://cloud.google.com/terms/service-terms.

const test = require('node:test');
const assert = require('node:assert/strict');
const {escapeHtml, formatTooltipHtml} = require('./tooltip');

test('escapeHtml escapes &, <, >, ", and single quotes', () => {
  assert.equal(
    escapeHtml('<b>North & "South"</b> \'East\''),
    '&lt;b&gt;North &amp; &quot;South&quot;&lt;/b&gt; &#39;East&#39;'
  );
});

test('escapeHtml handles numeric 0, null, and undefined cleanly', () => {
  assert.equal(escapeHtml(0), '0');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('formatTooltipHtml formats standard slices for D3 v7 and legacy signatures', () => {
  const d3v7Result = formatTooltipHtml(
    {},
    {data: {label: 'North', rendered: '80.0%'}}
  );
  assert.equal(
    d3v7Result,
    "North: <span style='color:orangered'>80.0%</span>"
  );

  const legacyResult = formatTooltipHtml(
    {data: {label: 'South', rendered: '42'}},
    0
  );
  assert.equal(
    legacyResult,
    "South: <span style='color:orangered'>42</span>"
  );
});

test('formatTooltipHtml escapes special characters in both label and value', () => {
  const result = formatTooltipHtml(
    {},
    {data: {label: '<b>Region</b> & "A"', rendered: '</span><i>10</i>'}}
  );
  assert.equal(
    result,
    "&lt;b&gt;Region&lt;/b&gt; &amp; &quot;A&quot;: <span style='color:orangered'>&lt;/span&gt;&lt;i&gt;10&lt;/i&gt;</span>"
  );

  const attrResult = formatTooltipHtml(
    {},
    {data: {label: '<img src="x" alt="Q1 \'26">', rendered: '&lt;b&gt;'}}
  );
  assert.equal(
    attrResult,
    "&lt;img src=&quot;x&quot; alt=&quot;Q1 &#39;26&quot;&gt;: <span style='color:orangered'>&amp;lt;b&amp;gt;</span>"
  );
});

test('escapeHtml escapes element attributes and pre-escaped entities in a single pass', () => {
  assert.equal(
    escapeHtml('<img src="x" title="A & \'B\'">'),
    '&lt;img src=&quot;x&quot; title=&quot;A &amp; &#39;B&#39;&quot;&gt;'
  );
  assert.equal(escapeHtml('&lt;b&gt;'), '&amp;lt;b&amp;gt;');
});

test('formatTooltipHtml preserves numeric 0 and handles empty or nullish values', () => {
  assert.equal(
    formatTooltipHtml({}, {data: {label: 0, rendered: 0}}),
    "0: <span style='color:orangered'>0</span>"
  );
  assert.equal(
    formatTooltipHtml({}, {data: {label: '', rendered: '10'}}),
    "<span style='color:orangered'>10</span>"
  );
  assert.equal(
    formatTooltipHtml({}, {data: {label: null, rendered: '50'}}),
    "<span style='color:orangered'>50</span>"
  );
  assert.equal(
    formatTooltipHtml({}, {data: {label: undefined, rendered: '25'}}),
    "<span style='color:orangered'>25</span>"
  );
  assert.equal(
    formatTooltipHtml({}, {data: {label: 'North', rendered: null}}),
    "North: <span style='color:orangered'></span>"
  );
  assert.equal(
    formatTooltipHtml({}, {data: {label: 'North', rendered: undefined}}),
    "North: <span style='color:orangered'></span>"
  );
  assert.equal(
    formatTooltipHtml(undefined, undefined),
    "<span style='color:orangered'></span>"
  );
});
