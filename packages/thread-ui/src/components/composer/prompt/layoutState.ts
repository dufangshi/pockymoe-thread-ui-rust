import type { ChangeOrigin } from './engine/types';

export type ComposerMode = 'rest' | 'open' | 'folded';

export interface LayoutState {
  readonly mode: ComposerMode;
  readonly hasText: boolean;
}

export type LayoutSignal =
  | { readonly type: 'expand' }
  | { readonly type: 'fold' }
  | { readonly type: 'content'; readonly hasText: boolean; readonly origin: ChangeOrigin };

const quietMode = (hasText: boolean): ComposerMode => (hasText ? 'folded' : 'rest');

export function createLayoutState(hasText: boolean): LayoutState {
  return { mode: quietMode(hasText), hasText };
}

function nextMode(state: LayoutState, signal: LayoutSignal): ComposerMode {
  if (signal.type === 'expand') return 'open';
  if (signal.type === 'fold') return quietMode(state.hasText);
  if (state.mode === 'open') return 'open';
  if (signal.origin === 'load') return quietMode(signal.hasText);
  return signal.hasText ? 'open' : 'rest';
}

export function reduceLayout(state: LayoutState, signal: LayoutSignal): LayoutState {
  const mode = nextMode(state, signal);
  const hasText = signal.type === 'content' ? signal.hasText : state.hasText;
  return mode === state.mode && hasText === state.hasText ? state : { mode, hasText };
}
