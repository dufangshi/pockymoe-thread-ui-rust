/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThreadDetailDto } from '@pockymoe/shared';
import { GraphChatThreadChatPanel } from '../graph-chat/GraphChatThreadChatPanel';
import { useQuoteScope, type QuoteScope } from './QuoteScope';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('QuoteScope.onAskInSideChat', () => {
  const detail = {
    thread: { id: 'main', workspaceId: 'w', title: 'Main', status: 'idle', activeTurnId: null },
    workspace: { id: 'w', label: 'W', absPath: '/w' },
    turns: [], pendingRequests: [], pendingSteers: [],
  } as unknown as ThreadDetailDto;
  let seen: QuoteScope | null = null;
  // Anything inside the pane (the selection popover) reads the pane's scope.
  const Timeline = () => { seen = useQuoteScope(); return null; };
  const quote = { text: 'The cache is cold', turnId: 't1', itemId: 'i1', ref: 't1/i1' };

  it("is the host's side chat where it offers one, and absent elsewhere", () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const first = vi.fn();
    const adapter = { openThread: vi.fn(), sendPrompt: vi.fn(), askInSideChat: first };
    act(() => root.render(<GraphChatThreadChatPanel detail={detail} adapter={adapter} timelineAdapter={{}} TimelineComponent={Timeline} transcriptItemCount={0} />));
    const scope = seen!;
    scope.onAskInSideChat!(quote);
    expect(first).toHaveBeenCalledExactlyOnceWith(quote);
    // A new adapter keeps the scope and reaches the latest handler.
    const second = vi.fn();
    act(() => root.render(<GraphChatThreadChatPanel detail={detail} adapter={{ ...adapter, askInSideChat: second }} timelineAdapter={{}} TimelineComponent={Timeline} transcriptItemCount={0} />));
    expect(seen).toBe(scope);
    scope.onAskInSideChat!(quote);
    expect(second).toHaveBeenCalledOnce();
    act(() => root.render(<GraphChatThreadChatPanel detail={detail} adapter={{ openThread: vi.fn(), sendPrompt: vi.fn() }} timelineAdapter={{}} TimelineComponent={Timeline} transcriptItemCount={0} />));
    expect(seen!.onAskInSideChat).toBeUndefined();
  });
});
