import { renderToStaticMarkup } from 'react-dom/server';
import type { ThreadTurnDto } from '@pockymoe/shared';
import { expect, it } from 'vitest';
import { PublicTranscript, transcriptSnapshot } from './PublicTranscript';
it.each([false, true])('shows embedded images and links without navigating to device paths (prose %s)', prose => {
  const snapshot = transcriptSnapshot('Report', [], 'light', { prose });
  snapshot.turns = [{ messages: [{ role: 'assistant', answer: true, text: '![chart](/work/plot%201.png) [full](./plot%201.png) [missing](missing.png) [web](https://example.org)' }] }];
  snapshot.images = { '/work/plot 1.png': 'data:image/png;base64,iVBORw0KGgo=' };
  snapshot.imageAliases = { './plot 1.png': '/work/plot 1.png' };
  const html = renderToStaticMarkup(<PublicTranscript snapshot={snapshot} />);
  expect(html).toContain('src="data:image/png;base64,iVBORw0KGgo="');
  expect(html).toContain('data-transcript-image="/work/plot 1.png"');
  expect(html).not.toContain('href="missing.png"');
  expect(html).toContain('href="https://example.org"');
});
it.each([false, true])('uses bundled copies for file URLs without opening local files (prose %s)', prose => {
  const snapshot = transcriptSnapshot('Report', [], 'light', { prose });
  snapshot.turns = [{ messages: [{ role: 'assistant', answer: true, text: '![chart](file:///work/chart%201.png) [full](file:///work/chart%201.png) ![missing](file:///private.png)' }] }];
  snapshot.images = { '/work/chart 1.png': 'data:image/png;base64,iVBORw0KGgo=' };
  const html = renderToStaticMarkup(<PublicTranscript snapshot={snapshot} />);
  expect(html).toContain('src="data:image/png;base64,iVBORw0KGgo="');
  expect(html).toContain('data-transcript-image="/work/chart 1.png"');
  expect(html).not.toContain('file:///');
});
it.each([null,'turn'])('exports consecutive switches anchored at %s', (anchor) => {
  const turns: ThreadTurnDto[] = anchor ? [{id:anchor,items:[],status:'completed',startedAt:null,error:null}] : [];
  const snapshot = transcriptSnapshot('Thread', turns, 'light');
  snapshot.harnessSwitches = ['one', 'two'].map(id => ({ id, kind: 'harnessSwitch' as const, text: '', afterTurnId: anchor, harnessSwitch: { fromAgentId: 'codex', agentId: 'claude', turns: 0 } }));
  const html = renderToStaticMarkup(<PublicTranscript snapshot={snapshot} />);
  expect(html.match(/class="thread-harness-switch"/g)).toHaveLength(2);
  expect(snapshot.turnCount).toBe(turns.length);
});
