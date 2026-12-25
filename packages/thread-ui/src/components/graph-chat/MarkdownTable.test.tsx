/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownCell, MarkdownTable } from './MarkdownTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.restoreAllMocks();
});

async function render(node: React.ReactNode) {
  const container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root!.render(node));
  return container;
}

const cell = (text: React.ReactNode) => <table><tbody><tr><MarkdownCell as="td">{text}</MarkdownCell></tr></tbody></table>;

describe('MarkdownCell', () => {
  it('keeps figures and short cells on one line and gives long ones a readable measure', async () => {
    const classOf = async (text: React.ReactNode) => (await render(cell(text))).querySelector('td')!.className;
    expect(await classOf('1,204.50')).toBe('is-figure');
    expect(await classOf('微信支付')).toBe('is-short');
    expect(await classOf('reconcile')).toBe('is-short');
    // Eight wide characters fill sixteen columns, the most a short cell holds.
    expect(await classOf('拆成两条流水处理')).toBe('is-short');
    expect(await classOf('回调晚于日切，记到次日')).toBe('is-prose');
    expect(await classOf(<>按 <code>settled_at</code> 归属</>)).toBe('is-prose');
  });
});

describe('MarkdownTable', () => {
  it('counts the columns past the right edge once, from the first row only', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const left = this instanceof HTMLTableCellElement ? this.cellIndex * 100 : 0;
      const right = this.classList.contains('thread-table-scroll') ? 300 : left + 100;
      return { left, right, top: 0, bottom: 20, width: right - left, height: 20, x: left, y: 0, toJSON() {} } as DOMRect;
    });
    const row = (as: 'th' | 'td') => <tr>{['a', 'b', 'c', 'd', 'e'].map(key => <MarkdownCell key={key} as={as}>{key}</MarkdownCell>)}</tr>;
    const container = await render(<MarkdownTable><thead>{row('th')}</thead><tbody>{row('td')}{row('td')}</tbody></MarkdownTable>);
    // Columns d and e start past 300px; the body's first row must not add two more.
    expect(container.querySelector('.thread-table-more')?.textContent).toBe('→ 2 more columns');
    expect(container.querySelector('.thread-table-frame')?.hasAttribute('data-more-right')).toBe(true);
    // The hint is its own line above the scroll box: not over the header row,
    // and not under the table where a phone's floating "Latest" button sits.
    expect(container.querySelector('.thread-table-hint-row > .thread-table-more')).not.toBeNull();
    expect(container.querySelector('.thread-table-hint-row')?.nextElementSibling?.className).toBe('thread-table-scroll');
  });

  it('keeps the hint row at the last column so the table does not move, and has none when it fits', async () => {
    let scrollWidth = 500;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() => scrollWidth);
    const row = (as: 'th' | 'td') => <tr>{['a', 'b', 'c'].map(key => <MarkdownCell key={key} as={as}>{key}</MarkdownCell>)}</tr>;
    const container = await render(<MarkdownTable><thead>{row('th')}</thead><tbody>{row('td')}</tbody></MarkdownTable>);
    const box = container.querySelector<HTMLDivElement>('.thread-table-scroll')!;
    expect(container.querySelector('.thread-table-hint-row')).not.toBeNull();
    // Scrolled to the last column: no more columns to name, but the row stays.
    box.scrollLeft = 200;
    await act(async () => box.dispatchEvent(new Event('scroll')));
    expect(container.querySelector('.thread-table-frame')?.hasAttribute('data-more-left')).toBe(true);
    expect(container.querySelector('.thread-table-frame')?.hasAttribute('data-more-right')).toBe(false);
    expect(container.querySelector('.thread-table-more')).toBeNull();
    expect(container.querySelector('.thread-table-hint-row')).not.toBeNull();
    // A table that fits reserves nothing.
    scrollWidth = 300;
    box.scrollLeft = 0;
    await act(async () => box.dispatchEvent(new Event('scroll')));
    expect(container.querySelector('.thread-table-hint-row')).toBeNull();
  });
});
