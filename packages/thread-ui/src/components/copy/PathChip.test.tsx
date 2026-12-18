import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PathChip } from './PathChip';

it('shortens a long file name in its middle, keeping its extension', () => {
  const html = renderToStaticMarkup(<PathChip path="/home/dev/uploads/wechat_settlement_export_2026-12-09_full_with_fees.csv" />);
  expect(html).toContain('<span class="path-chip-head">/home/dev/uploads/</span>');
  // The last segment is a MiddleName: its end and extension never fall to an ellipsis.
  expect(html).toContain('class="path-chip-tail"><span class="middle-name">');
  expect(html).toContain('<span class="middle-name-tail">_fees.csv</span>');
});
