// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { ThreadHistoryItemDto } from '@pockymoe/shared';
import { GraphChatImageItem } from './GraphChatHistoryItems';

it('previews generated images as thumbnails and opens the original on demand', () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const getImageAssetUrl = vi.fn(({ path, variant }: { threadId: string; path: string; variant?: 'thumbnail' }) =>
    `/image?path=${path}${variant ? `&variant=${variant}` : ''}`);
  const onOpen = vi.fn();
  const item = {
    id: 'i1',
    kind: 'image',
    text: 'A cat',
    assetPath: '.temp/threads/t1/cat.png',
  } as unknown as ThreadHistoryItemDto & { kind: 'image' };
  try {
    act(() => root.render(<GraphChatImageItem threadId="t1" item={item} onOpen={onOpen} getImageAssetUrl={getImageAssetUrl} />));
    expect(container.querySelector('img')!.getAttribute('src')).toBe('/image?path=.temp/threads/t1/cat.png&variant=thumbnail');
    expect(getImageAssetUrl).toHaveBeenCalledTimes(1);
    act(() => container.querySelector<HTMLButtonElement>('button')!.click());
    expect(onOpen).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"] img')!.getAttribute('src')).toBe('/image?path=.temp/threads/t1/cat.png');
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // The picture's path is a PathChip (ui-principles §2): a tap shows all of it, and it copies.
    const chip = container.querySelector('.thread-graph-history-event-path')!;
    expect(chip.classList.contains('path-chip')).toBe(true);
    expect(chip.querySelector('.middle-name-tail, .path-chip-tail')!.textContent).toContain('.png');
    expect(chip.querySelector('.copy-button')).not.toBeNull();
    const text = chip.querySelector<HTMLButtonElement>('.path-chip-text')!;
    act(() => text.click());
    expect(text.getAttribute('aria-expanded')).toBe('true');
    expect(onOpen).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
