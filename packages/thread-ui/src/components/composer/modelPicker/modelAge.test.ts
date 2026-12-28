import { describe, expect, it } from 'vitest';
import type { ModelOptionDto } from '@pockymoe/shared';
import { modelLine, splitOlderModels } from './modelAge';

const option = (model: string, isDefault = false) => ({ id: model, model, displayName: model, isDefault }) as ModelOptionDto;
const names = (models: ModelOptionDto[]) => models.map((model) => model.model);

describe('modelLine', () => {
  it('reads the family and version out of common ids', () => {
    expect(modelLine('claude-opus-5-5')).toEqual({ family: 'opus', version: [5, 5] });
    expect(modelLine('claude-3-5-sonnet-20241022')).toEqual({ family: 'sonnet', version: [3, 5] });
    expect(modelLine('gpt-6.1-sol')).toEqual({ family: 'gpt-sol', version: [6, 1] });
    expect(modelLine('Opus 4.8')).toEqual({ family: 'opus', version: [4, 8] });
    expect(modelLine('gemini-3.5-flash-lite')).toEqual({ family: 'gemini-flash-lite', version: [3, 5] });
    expect(modelLine('anthropic/claude-opus-5')).toEqual({ family: 'anthropic/opus', version: [5] });
  });

  it('says nothing without a version', () => {
    expect(modelLine('auto')).toBeNull();
    expect(modelLine('sonnet')).toBeNull();
    expect(modelLine('deepseek-chat-20250101')).toBeNull();
  });
});

describe('splitOlderModels', () => {
  const long = ['auto', 'claude-opus-5-5', 'claude-opus-5', 'claude-opus-4-8', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-haiku-4-5', 'gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6.1-luna'];

  it('folds only what the same line has a newer version of', () => {
    const { shown, older } = splitOlderModels(long.map((id) => option(id)));
    expect(names(older)).toEqual(['claude-opus-5', 'claude-opus-4-8', 'claude-sonnet-5', 'gpt-6.1-sol']);
    expect(names(shown)).toEqual(['auto', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-4-5', 'gpt-6.2-sol', 'gpt-6.1-luna']);
  });

  it('never folds the current or the default model', () => {
    const { older } = splitOlderModels(long.map((id) => option(id, id === 'claude-sonnet-5')), 'claude-opus-4-8');
    expect(names(older)).not.toContain('claude-opus-4-8');
    expect(names(older)).not.toContain('claude-sonnet-5');
  });

  it('leaves a short list, and one whose ages cannot be told, as it is', () => {
    expect(splitOlderModels(long.slice(0, 8).map((id) => option(id))).older).toEqual([]);
    const unknown = Array.from({ length: 20 }, (_, index) => option(`model-${'abcdefghijklmnopqrst'[index]}`));
    expect(splitOlderModels(unknown)).toEqual({ shown: unknown, older: [] });
  });
});
