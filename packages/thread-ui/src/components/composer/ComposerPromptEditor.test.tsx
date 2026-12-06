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
            onQuoteComment={vi.fn()}
            onRemoveQuote={vi.fn()}
            onClearQuotes={vi.fn()}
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

    const chip = host.querySelector<HTMLElement>('.composer-quote-stack')!;
    expect(chip).toBeTruthy();
    expect(chip.textContent).toContain('1 annotation');
    flushSync(() => chip.querySelector<HTMLButtonElement>('.composer-quote-stack-open')!.click());
    const row = document.querySelector<HTMLButtonElement>('.quote-stack-go')!;
    expect(row.textContent).toContain('auth.ts:12');
    expect(row.getAttribute('data-file-quote')).toBe('true');
    expect(document.querySelector('.quote-stack-comment')?.textContent).toBe('Check expiry edge case');
    await vi.waitFor(() => {
      expect(chip.getAttribute('data-just-added')).toBe('true');
      expect(host.querySelector('[role="status"]')?.textContent).toContain('auth.ts:12');
    });
    root.unmount();
  });

  it('shows a pre-send warning notice and card detail when a photo is attached to a non-vision model', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const promptRef = createRef<HTMLDivElement>();
    const renderNotice = (hasUnsupportedImage: boolean, imageSupported: boolean) => {
      flushSync(() => {
        root.render(
          <ComposerPromptEditor
            promptRef={promptRef}
            prompt="[PHOTO shot.png]"
            hasUnsupportedImage={hasUnsupportedImage}
            imageSupported={imageSupported}
            disabled={false}
            promptPlaceholder="Ask"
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

    renderNotice(true, false);
    const notice = host.querySelector('[data-composer-image-unsupported]');
    expect(notice).toBeTruthy();
    expect(notice?.textContent).toContain('Not sent: this model does not read images');
    expect(notice?.textContent).toContain('Settings → Upstreams');

    // Tapping an unsupported photo tile shows the same notice inside its floating card.
    const tile = document.createElement('span');
    tile.dataset.segmentType = 'attachment';
    tile.dataset.kind = 'photo';
    tile.dataset.family = 'image';
    tile.dataset.name = 'shot.png';
    tile.dataset.imageUnsupported = 'true';
    promptRef.current?.append(tile);
    flushSync(() => {
      tile.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const cardNotice = document.body.querySelector('.attachment-card-notice');
    expect(cardNotice?.textContent).toContain('Not sent: this model does not read images');

    // Switching to a vision model removes the composer notice immediately.
    renderNotice(false, true);
    expect(host.querySelector('[data-composer-image-unsupported]')).toBeNull();
    root.unmount();
  });
});
