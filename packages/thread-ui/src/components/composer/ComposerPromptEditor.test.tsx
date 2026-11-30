// @vitest-environment jsdom

import { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ComposerPromptEditor } from './ComposerPromptEditor';
import { quoteSource } from '../quotes/QuoteScope';
import type { ComposerQuoteDraft } from './composerUtils';

afterEach(() => {
  document.body.innerHTML = '';
  delete (window as Window & { webkit?: unknown }).webkit;
});

function renderEditor(disabled = false) {
  const host = document.createElement('div');
  document.body.append(host);
  const promptRef = createRef<HTMLDivElement>();
  createRoot(host).render(
    <ComposerPromptEditor
      promptRef={promptRef}
      prompt=""
      disabled={disabled}
      promptPlaceholder="Ask Codex"
      canInterrupt={false}
      interruptLabel="Stop"
      composerPromptRegionClassName="prompt-region"
      graphChatInputClassName="prompt-input"
      onInput={vi.fn()}
      onPaste={vi.fn()}
      onKeyDown={vi.fn()}
      onKeyUp={vi.fn()}
      onMouseUp={vi.fn()}
      onBlur={vi.fn()}
      onDragEnter={vi.fn()}
      onDragOver={vi.fn()}
      onDragLeave={vi.fn()}
      onDrop={vi.fn()}
    />,
  );
  return { host, promptRef };
}

describe('ComposerPromptEditor', () => {
  it('leaves pointer focus to mobile browsers outside the iOS native bridge', async () => {
    const { promptRef } = renderEditor();
    await new Promise((resolve) => setTimeout(resolve, 0));
    promptRef.current?.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(document.activeElement).not.toBe(promptRef.current);
    expect(promptRef.current?.getAttribute('inputmode')).toBe('text');
    expect(promptRef.current?.getAttribute('contenteditable')).toBe('plaintext-only');
  });

  it('focuses synchronously on pointer down inside the iOS native bridge', async () => {
    (
      window as Window & {
        webkit?: { messageHandlers: { remoteCodex: object } };
      }
    ).webkit = { messageHandlers: { remoteCodex: {} } };
    const { promptRef } = renderEditor();
    await new Promise((resolve) => setTimeout(resolve, 0));
    promptRef.current?.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(document.activeElement).toBe(promptRef.current);
  });

  it('does not focus a disabled editor', async () => {
    const { promptRef } = renderEditor(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    promptRef.current?.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(document.activeElement).not.toBe(promptRef.current);
  });

  it('shows file:line labels and arrival highlight when a diff quote arrives in the composer (G1-18)', async () => {
    expect(quoteSource({ text: 'code', from: 'user', path: 'src/auth.ts', startLine: 12, endLine: 12, turn: null, turnId: null, itemId: null })).toBe('src/auth.ts:12');
    expect(quoteSource({ text: 'code', from: 'user', path: 'src/auth.ts', startLine: 12, endLine: 15, turn: null, turnId: null, itemId: null })).toBe('src/auth.ts:12–15');

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const promptRef = createRef<HTMLDivElement>();
    const renderWith = (quotes: ComposerQuoteDraft[]) => {
      flushSync(() => {
        root.render(
          <ComposerPromptEditor
            promptRef={promptRef}
            prompt={quotes.map(q => q.placeholder).join(' ')}
            quotes={quotes}
            disabled={false}
            promptPlaceholder="Ask Codex"
            canInterrupt={false}
            interruptLabel="Stop"
            composerPromptRegionClassName="prompt-region"
            graphChatInputClassName="prompt-input"
            onInput={vi.fn()}
            onPaste={vi.fn()}
            onKeyDown={vi.fn()}
            onKeyUp={vi.fn()}
            onMouseUp={vi.fn()}
            onBlur={vi.fn()}
            onDragEnter={vi.fn()}
            onDragOver={vi.fn()}
            onDragLeave={vi.fn()}
            onDrop={vi.fn()}
          />,
        );
      });
    };

    renderWith([]);
    const arrived: ComposerQuoteDraft = {
      kind: 'quote',
      clientId: 'q-1',
      originalName: 'src/auth.ts',
      placeholder: '[QUOTE 1]',
      quote: {
        path: 'src/auth.ts',
        startLine: 12,
        endLine: 12,
        text: 'export function verifyToken() {}',
        comment: 'Check expiry edge case',
        from: 'user',
        turn: null,
        turnId: null,
        itemId: null,
      },
    };
    renderWith([arrived]);

    const chip = host.querySelector<HTMLButtonElement>('.composer-quote-mark')!;
    expect(chip).toBeTruthy();
    expect(chip.textContent).toContain('auth.ts:12');
    expect(chip.getAttribute('data-file-quote')).toBe('true');
    await vi.waitFor(() => {
      expect(chip.getAttribute('data-just-added')).toBe('true');
      expect(host.querySelector('[role="status"]')?.textContent).toContain('auth.ts:12');
    });
    root.unmount();
  });
});
