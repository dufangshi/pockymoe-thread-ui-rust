// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { THEME_FEATURES, documentThemeFeatures, hasThemeFeature, isThemeFeature, surfaceBehind, useDocumentThemeRevision, useThemeFeature, type ThemeFeature } from './themeHooks';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function Probe({ flag }: { flag: ThemeFeature }) {
  const enabled = useThemeFeature(flag);
  const revision = useDocumentThemeRevision();
  return <output data-enabled={String(enabled)} data-revision={revision} />;
}

function mount(flag: ThemeFeature) {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Probe flag={flag} />));
  return () => host!.querySelector('output')!;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  delete document.documentElement.dataset.themeFeatures;
  delete document.documentElement.dataset.themePreset;
});

describe('theme features', () => {
  it('lists a fixed catalog and ignores unknown flags', () => {
    expect(THEME_FEATURES).toContain('composer.richMenus');
    expect(isThemeFeature('composer.richMenus')).toBe(true);
    expect(isThemeFeature('composer.rich')).toBe(false);
    document.documentElement.dataset.themeFeatures = 'composer.richMenus  future.flag transcript.agentByline';
    expect(documentThemeFeatures()).toEqual(['composer.richMenus', 'transcript.agentByline']);
    expect(hasThemeFeature('composer.richMenus')).toBe(true);
    expect(hasThemeFeature('composer.modelAvatar')).toBe(false);
  });

  it('re-renders when the host applies another pack or flag set', async () => {
    const output = mount('composer.modelAvatar');
    expect(output().dataset.enabled).toBe('false');
    await act(async () => {
      document.documentElement.dataset.themePreset = 'plum-pocket';
      document.documentElement.dataset.themeFeatures = 'composer.modelAvatar';
      await Promise.resolve();
    });
    expect(output().dataset.enabled).toBe('true');
    expect(output().dataset.revision).toBe('plum-pocket|composer.modelAvatar');
    await act(async () => { document.documentElement.dataset.themeFeatures = ''; await Promise.resolve(); });
    expect(output().dataset.enabled).toBe('false');
    expect(output().dataset.revision).toBe('plum-pocket|');
  });
});

describe('the surface behind a popup', () => {
  it('passes over see-through tints to the first solid paint', () => {
    const panel = document.createElement('div'), row = document.createElement('div'), name = document.createElement('span');
    panel.append(row); row.append(name);
    const paint = new Map<Element, string>([[name, 'rgba(0, 0, 0, 0)'], [row, 'oklab(0 0 0 / 0)'], [panel, 'oklch(0.865 0.009 145)']]);
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation(node => ({ backgroundColor: paint.get(node as Element) ?? '' }) as CSSStyleDeclaration);
    try {
      expect(surfaceBehind(name)).toBe('oklch(0.865 0.009 145)');
      paint.set(row, 'rgba(246, 234, 216, 0.02)');
      expect(surfaceBehind(name)).toBe('oklch(0.865 0.009 145)');
      paint.set(row, 'color(srgb 0.1 0.2 0.3 / 50%)');
      expect(surfaceBehind(name)).toBe('oklch(0.865 0.009 145)');
      paint.set(row, 'rgb(32, 42, 48)');
      expect(surfaceBehind(name)).toBe('rgb(32, 42, 48)');
    } finally { spy.mockRestore(); }
  });
});
