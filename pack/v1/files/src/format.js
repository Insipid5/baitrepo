{{! baitrepo canary fixture: csvpeek summary and table output. }}
'use strict';

const { table } = require('tablefmt');

const round = (n) => Math.round(n * 100) / 100;
const isNumber = (v) => v !== undefined && v.trim() !== '' && !Number.isNaN(Number(v));

function summarize(rows) {
  const [header = [], ...body] = rows;
  const totals = {};
  header.forEach((name, i) => {
    const cells = body.map((row) => row[i]);
    if (body.length > 0 && cells.every(isNumber)) {
      totals[name] = round(cells.reduce((sum, v) => sum + Number(v), 0));
    }
  });
  return { rows: body.length, columns: header.length, totals };
}

function renderSummary(summary) {
  const lines = [`rows: ${summary.rows}  columns: ${summary.columns}`];
  const names = Object.keys(summary.totals);
  if (names.length) lines.push(table([['column', 'total'], ...names.map((n) => [n, String(summary.totals[n])])]));
  return lines.join('\n');
}

function renderPreview(rows, n) {
  return table(rows.slice(0, n + 1));
}

module.exports = { summarize, renderSummary, renderPreview };
