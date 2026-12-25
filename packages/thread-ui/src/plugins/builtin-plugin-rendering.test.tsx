/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import type { PluginDto } from '@pockymoe/shared';
import { builtinFrontendPlugins } from '../builtin-plugins';
import { createDefaultPluginContextValue, mergePluginState, pluginCapabilities } from './plugin-context';

describe('built-in plugin rendering', () => {
  it('registers built-in plugins with Content Quality disabled by default', () => {
    const plugins = createDefaultPluginContextValue(builtinFrontendPlugins);
    expect(plugins.plugins.map((plugin) => plugin.id)).toEqual([
      'remote-codex.terminal',
      'pockymoe.content-quality',
      'pockymoe.vscode',
      'pockymoe.plane',
    ]);
    expect(plugins.plugins.find(plugin => plugin.id === 'pockymoe.content-quality')?.enabled).toBe(false);
    expect(plugins.plugins.find(plugin => plugin.id === 'pockymoe.plane')?.enabled).toBe(false);
    expect(plugins.plugins.find(plugin => plugin.id === 'pockymoe.vscode')?.enabled).toBe(false);
    expect(plugins.getWebPanels()).toEqual([]);
    expect(plugins.getThreadPanels()).toEqual([
      { id: 'terminal', kind: 'terminal', label: 'Terminal' },
    ]);
    expect(
      plugins.renderInlineCode({
        code: '3\nwater\nO 0 0 0',
        language: 'xyz',
        isIncomplete: false,
      }),
    ).toBeNull();
  });

  it('keeps the device availability report for built-in plugins', () => {
    const reported = {
      id: 'remote-codex.terminal',
      enabled: false,
      source: 'builtin',
      available: false,
      unavailableReasonCode: 'unsupported_platform',
      unavailableReason: 'Terminal is unavailable on this platform.',
    } as unknown as PluginDto;
    const merged = mergePluginState(builtinFrontendPlugins, [reported]);
    const terminal = merged.find((plugin) => plugin.id === reported.id) as PluginDto & { available?: boolean; unavailableReason?: string };
    expect(terminal).toMatchObject({ name: 'Terminal', enabled: false, available: false });
    expect(terminal.unavailableReason).toBe('Terminal is unavailable on this platform.');
    expect(terminal.capabilities.threadPanels[0]?.kind).toBe('terminal');
  });

  it('drops the retired DeepSeek Harness plugin that a device not yet updated still reports', () => {
    const reported = {
      id: 'remote-codex.deepseek-harness', name: 'DeepSeek Harness', version: '1', description: '', remoteCodex: '*', enabled: true, source: 'builtin', available: true,
      capabilities: { artifactTypes: [], timelineRenderers: [], threadPanels: [{ id: 'deepseek-harness', label: 'DeepSeek Harness', kind: 'harness:deepseek', artifactTypes: [] }] },
    } as PluginDto;
    const merged = mergePluginState(builtinFrontendPlugins, [reported]);
    expect(merged.map((plugin) => plugin.id)).not.toContain(reported.id);
    expect(pluginCapabilities(builtinFrontendPlugins, merged).getThreadPanels().map((panel) => panel.kind)).toEqual(['terminal']);
  });

  it('lists the web panels the device declares, for enabled and available plugins only', () => {
    const vscode = builtinFrontendPlugins.find(plugin => plugin.manifest.id === 'pockymoe.vscode')!;
    const panel = { id: 'editor', label: 'VS Code', icon: 'code' };
    const reported = (enabled: boolean, available = true): PluginDto => ({
      ...vscode.manifest, enabled, available,
      capabilities: { ...vscode.manifest.capabilities, webPanels: [panel] },
    });
    const scope = (plugin: PluginDto) => {
      const merged = mergePluginState(builtinFrontendPlugins, [plugin]);
      return { ...createDefaultPluginContextValue(builtinFrontendPlugins), ...pluginCapabilities(builtinFrontendPlugins, merged) };
    };
    expect(scope(reported(true)).getWebPanels()).toEqual([{ pluginId: 'pockymoe.vscode', ...panel }]);
    expect(scope(reported(false)).getWebPanels()).toEqual([]);
    expect(scope(reported(true, false)).getWebPanels()).toEqual([]);
    // An installed plugin needs no Web module for its panel.
    const external: PluginDto = { id: 'owner.notebook', name: 'Notebook', version: '1', description: '', remoteCodex: '*', enabled: true,
      capabilities: { artifactTypes: [], timelineRenderers: [], threadPanels: [], webPanels: [{ id: 'lab', label: 'Lab', icon: 'notebook' }] } };
    expect(pluginCapabilities(builtinFrontendPlugins, mergePluginState(builtinFrontendPlugins, [external])).getWebPanels())
      .toEqual([{ pluginId: 'owner.notebook', id: 'lab', label: 'Lab', icon: 'notebook' }]);
  });

  it('retains backend action capabilities alongside frontend metadata', () => {
    const module = builtinFrontendPlugins.find(plugin => plugin.manifest.id === 'pockymoe.content-quality')!;
    const reported: PluginDto = { ...module.manifest, enabled: false, capabilities: { ...module.manifest.capabilities, actions: ['newBackendAction'] } };
    expect(mergePluginState(builtinFrontendPlugins, [reported]).find(plugin => plugin.id === reported.id)?.capabilities.actions).toEqual(['newBackendAction']);
  });
});
