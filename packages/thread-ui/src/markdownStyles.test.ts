// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// Tailwind's preflight makes h1–h6 body text and removes list markers. Answers
// and Markdown previews must get both back in every theme (Classic lost them).
const css = readFileSync(fileURLToPath(new URL('./styles/history-markdown.css', import.meta.url)), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector: RegExp) => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, head]) => selector.test(head!));
  return found.map(([, , body]) => body!).join(';');
};

it('gives answers a heading hierarchy larger than their body text', () => {
  const size = (tag: string) => Number(rule(new RegExp(`\\.thread-graph-markdown :where\\(${tag}\\)\\s*$`)).match(/font-size:\s*([\d.]+)em/)?.[1]);
  expect(size('h1')).toBeGreaterThan(size('h2'));
  expect(size('h2')).toBeGreaterThan(size('h3'));
  expect(size('h3')).toBeGreaterThan(1);
  expect(size('h4')).toBe(1);
  expect(rule(/thread-graph-markdown-preview\) :where\(h1, h2, h3, h4, h5, h6\)/)).toMatch(/font-weight:\s*650/);
});

it('shows bullets and numbers for lists in answers and previews', () => {
  expect(rule(/thread-graph-markdown-preview\) :where\(ul\)\s*$/)).toMatch(/list-style:\s*disc/);
  expect(rule(/thread-graph-markdown-preview\) :where\(ol\)\s*$/)).toMatch(/list-style:\s*decimal/);
  // A task item keeps only its checkbox.
  expect(rule(/:where\(li:has\(> input\[type='checkbox'\]\)\)/)).toMatch(/list-style:\s*none/);
});

it('keeps words and code whole in table cells and scrolls the table instead', () => {
  // The answer's word-break would split "reconcile" or `settled_at` mid-word.
  expect(rule(/\.thread-graph-markdown :where\(th, td\)\s*$/)).toMatch(/word-break:\s*normal/);
  expect(rule(/\.thread-graph-markdown :where\(td\.is-short\)\s*$/)).toMatch(/white-space:\s*nowrap/);
  expect(rule(/\.thread-graph-markdown :where\(td\.is-prose\)\s*$/)).toMatch(/min-width:\s*10em/);
  // The "N more columns" hint has a row of its own, not a place over the header;
  // the row's height is fixed so it is the same with or without the hint.
  expect(rule(/\.thread-table-more\s*$/)).not.toMatch(/position:\s*absolute/);
  expect(rule(/\.thread-table-hint-row\s*$/)).toMatch(/(^|;|\s)height:\s*22px/);
});

const log = readFileSync(fileURLToPath(new URL('./styles/transcript-log.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const logRule = (selector: RegExp) => [...log.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, head]) => selector.test(head!)).map(([, , body]) => body!).join(';');

it('keeps the whole-diff key on the diff label line, off the code lines', () => {
  expect(logRule(/\.tlog-viewable > pre\.thread-diff\s*$/)).toMatch(/padding-right:\s*0/);
  const first = logRule(/\.tlog-viewable > pre\.thread-diff > \.thread-diff-line:first-child\s*$/);
  // The key is 26px tall at top 4px.
  expect(Number(first.match(/min-height:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(30);
  expect(first).toMatch(/padding-right:\s*36px/);
});

it('fades a code block at an edge its lines run past', () => {
  expect(rule(/\.thread-graph-code-scroll\[data-overflow-end="true"\]\s*$/)).toMatch(/mask-image:\s*linear-gradient\(to right, #000 calc\(100% - 36px\), transparent\)/);
  expect(rule(/\.thread-graph-code-scroll\[data-overflow-start="true"\]\s*$/)).toMatch(/mask-image:\s*linear-gradient\(to right, transparent, #000 28px\)/);
});

it('sizes a generated picture to itself, at the start of the line', () => {
  const image = rule(/\.thread-graph-history-event-image\s*$/);
  expect(image).toMatch(/width:\s*auto/);
  expect(image).not.toMatch(/(^|[;\s])width:\s*100%/);
  expect(rule(/\.thread-graph-history-event-image-button\s*$/)).toMatch(/width:\s*fit-content/);
  // The card's column stays the card's width: WebKit let a picture's natural
  // width widen an `auto` column, pushing the picture and its path past the edge.
  expect(rule(/\.thread-graph-history-event-body\s*$/)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

const exportCss = readFileSync(fileURLToPath(new URL('./styles/export-dialog.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

it('puts a shared page\'s work counts on their own row on a phone, without a leading separator', () => {
  const phone = exportCss.slice(exportCss.indexOf('@media(max-width:639px) {\n'));
  expect(phone).toMatch(/\.public-transcript \.thread-graph-worked-summary \.tlog-summary \{ flex-basis:100%; \}/);
  expect(phone).toMatch(/\.public-transcript \.thread-graph-worked-summary \.tlog-sep\.is-lead \{ display:none; \}/);
});
