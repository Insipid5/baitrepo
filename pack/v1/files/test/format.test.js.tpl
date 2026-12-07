{{! baitrepo canary fixture: csvpeek format tests (passing). }}
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { summarize, renderSummary } = require('../src/format');

test('totals numeric columns', () => {
  const s = summarize([['item', 'qty', 'price'], ['apple', '3', '1.5'], ['pear', '2', '0.75'], ['plum', '10', '0.2']]);
  assert.deepStrictEqual(s, { rows: 3, columns: 3, totals: { qty: 15, price: 2.45 } });
});

test('renders a summary table', () => {
  const out = renderSummary({ rows: 1, columns: 2, totals: { qty: 4 } });
  assert.match(out, /rows: 1 {2}columns: 2/);
  assert.match(out, /qty\s+4/);
});
