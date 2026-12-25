// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { derivePromptKeyDownAction } from './composerUtils';
import { useTouchKeyboard } from './ComposerSheet';

function read(): boolean {
  let value = false;
  function Probe() { value = useTouchKeyboard(); return null; }
  const root = createRoot(document.createElement('div'));
  flushSync(() => root.render(<Probe />));
  root.unmount();
  return value;
}

function mockTouch(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse') ? matches : false,
    media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
}

describe('Return on a touch keyboard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is detected from a coarse pointer without hover', () => {
    mockTouch(true);
    expect(read()).toBe(true);
    mockTouch(false);
    expect(read()).toBe(false);
  });

  it('adds a line instead of sending when the composer falls back to Ctrl+Enter', () => {
    // ThreadComposer passes 'ctrlEnter' whenever useTouchKeyboard() is true.
    const action = derivePromptKeyDownAction({ key: 'Enter', metaKey: false, ctrlKey: false, sendShortcut: 'ctrlEnter', busy: false, disabled: false });
    expect(action.submit).toBe(false);
    expect(action.preventDefault).toBe(false);
  });
});
