// Report writer: scorecard.html, scorecard.svg, result.json, scorecard.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { render as renderHtml } from './html.mjs';
import { render as renderSvg } from './svg.mjs';
import { render as renderMarkdown } from './markdown.mjs';
import { render as renderTerminal } from './terminal.mjs';

export { renderHtml, renderSvg, renderMarkdown, renderTerminal };

export function writeReports(result, outDir) {
  mkdirSync(outDir, { recursive: true });
  const paths = {
    html: path.join(outDir, 'scorecard.html'),
    svg: path.join(outDir, 'scorecard.svg'),
    json: path.join(outDir, 'result.json'),
    md: path.join(outDir, 'scorecard.md'),
  };
  writeFileSync(paths.svg, renderSvg(result) + '\n', 'utf8');
  writeFileSync(paths.html, renderHtml(result), 'utf8');
  writeFileSync(paths.json, JSON.stringify(result, null, 2) + '\n', 'utf8');
  writeFileSync(paths.md, renderMarkdown(result), 'utf8');
  return paths;
}

export default { writeReports };
