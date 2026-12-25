import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { MiddleName } from './MiddleName';
it('keeps an extensionless model suffix while truncating the middle', () => {
  const html = renderToStaticMarkup(<MiddleName name="provider-a-very-long-model-name-2026-11-02" />);
  expect(html).toContain('middle-name-tail">26-11-02</span>');
  expect(html).toContain('provider-a-very-long-model-name-20');
});
it('retains a short extension and leaves short names intact', () => {
  expect(renderToStaticMarkup(<MiddleName name="a-very-long-file-name.test.tsx" />)).toContain('middle-name-tail">.test.tsx</span>');
  const html = renderToStaticMarkup(<MiddleName name="grok-4.7" />);
  expect(html).toContain('grok-4.7'); expect(html).not.toContain('middle-name-tail');
});
it('keeps the extension of a short name that does not fit', () => {
  expect(renderToStaticMarkup(<MiddleName name="diagram.drawio" />)).toContain('middle-name-head">diagram</span><span class="middle-name-tail">.drawio</span>');
});
it('keeps the leading separator and full last segment for paths so first letters are never cut', () => {
  const repoHtml = renderToStaticMarkup(
    <MiddleName name="/home/ubuntu/dev/remoteCodex.worktrees/settings-ui/.scratch/git-audit-round2/ws/side-tool" />,
  );
  expect(repoHtml).toContain('middle-name-head">/home/ubuntu/dev/remoteCodex.worktrees/settings-ui/.scratch/git-audit-round2/ws</span>');
  expect(repoHtml).toContain('middle-name-tail">/side-tool</span>');

  const trailingSlashHtml = renderToStaticMarkup(<MiddleName name="apps/billing/src/core/" />);
  expect(trailingSlashHtml).toContain('middle-name-head">apps/billing/src</span>');
  expect(trailingSlashHtml).toContain('middle-name-tail">/core/</span>');

  const worktreeHtml = renderToStaticMarkup(<MiddleName name="../acme-app.worktrees/wt-deleted" />);
  expect(worktreeHtml).toContain('middle-name-head">../acme-app.worktrees</span>');
  expect(worktreeHtml).toContain('middle-name-tail">/wt-deleted</span>');

  const tinyPathHtml = renderToStaticMarkup(<MiddleName name="src/auth" />);
  expect(tinyPathHtml).toContain('middle-name-head">src/auth</span>');
  expect(tinyPathHtml).not.toContain('middle-name-tail');
});
it('ignores dots in ancestor directories when a path has a very long final segment', () => {
  const html = renderToStaticMarkup(<MiddleName name="/repo/.scratch/a-very-long-extensionless-directory-name-2026" />);
  expect(html).toContain('middle-name-tail">ame-2026</span>');
});
