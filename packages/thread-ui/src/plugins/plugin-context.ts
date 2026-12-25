import { createContext, type ReactNode } from 'react';
import type { SettingsSection } from '../components/SettingsPanels';

import type {
  ImportPluginInput,
  PluginDto,
  ThreadArtifactDto,
} from '@pockymoe/shared';
import type {
  ArtifactRenderContext,
  FrontendPluginModule,
  InlineCodeRenderContext,
  MessagePresentation,
  MessagePresentationContext,
  PluginActionOutputContext,
  ThreadPanelContribution,
  ThreadPluginDto,
  WebPanelContribution,
  ThreadPluginSettingsInput,
  ThreadPluginSettingsSnapshot,
} from './plugin-types';
import type { PluginProviderAdapter } from './PluginProvider';

export interface PluginContextValue {
  plugins: PluginDto[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  importPluginManifest: (input: ImportPluginInput) => Promise<void>;
  setPluginEnabled: (pluginId: string, enabled: boolean) => Promise<void>;
  /** Whether conversations that follow the device have the plugin on. */
  setPluginDefaultEnabled: (pluginId: string, enabled: boolean) => Promise<void>;
  uninstallPlugin: (pluginId: string) => Promise<void>;
  renderArtifact: (context: ArtifactRenderContext) => ReactNode | null;
  renderInlineCode: (context: InlineCodeRenderContext) => ReactNode | null;
  hasRendererForArtifact: (artifact: ThreadArtifactDto) => boolean;
  getThreadPanels: () => ThreadPanelContribution[];
  /** Web panels of the plugins enabled in this scope (in a conversation: there). */
  getWebPanels: () => WebPanelContribution[];
  /** Sections are ids `plugin:<pluginId>:<sectionId>`; pass a plugin id for one plugin's sections. */
  getSettingsSections: (pluginId?: string) => SettingsSection[];
  presentMessage: (
    context: MessagePresentationContext,
  ) => MessagePresentation | null;
  renderActionOutput: (
    pluginId: string,
    context: PluginActionOutputContext,
  ) => ReactNode | null;
  /** The plugin modules this host ships. */
  modules?: FrontendPluginModule[];
  adapter?: PluginProviderAdapter;
  /** Changes whenever device-wide plugin settings are saved. */
  settingsVersion?: number;
  /** Whether `plugins` reflects the device's answer rather than module defaults. */
  devicePluginsKnown?: boolean;
  /** Inside a conversation scope: the device-wide context, for global management. */
  device?: PluginContextValue;
  /** Inside a conversation scope: its switches and settings. */
  thread?: ThreadPluginScopeState;
}

export type ThreadPluginScopeStatus =
  | 'loading'
  | 'ready'
  | 'unsupported'
  | 'forbidden'
  | 'error';

export interface ThreadPluginScopeState {
  threadId: string;
  status: ThreadPluginScopeStatus;
  plugins: ThreadPluginDto[];
  error: string | null;
  /** Per plugin: the last failed change, kept until the next attempt. */
  pluginErrors: Record<string, { message: string; conflict: boolean }>;
  pending: Record<string, boolean>;
  reload: () => Promise<void>;
  setEnabledOverride: (
    pluginId: string,
    enabled: boolean | null,
  ) => Promise<void>;
  resetSettings: (pluginId: string) => Promise<void>;
  loadSettings: (pluginId: string) => Promise<ThreadPluginSettingsSnapshot>;
  saveSettings: (
    pluginId: string,
    input: ThreadPluginSettingsInput,
  ) => Promise<ThreadPluginSettingsSnapshot>;
}

type PluginCapabilities = Pick<
  PluginContextValue,
  | 'renderArtifact'
  | 'renderInlineCode'
  | 'hasRendererForArtifact'
  | 'getThreadPanels'
  | 'getWebPanels'
  | 'presentMessage'
  | 'renderActionOutput'
>;

/**
 * Renderers and panels for the plugins enabled in a scope. Stored results (such as a
 * polished reply) are presented by any shipped module, so turning a plugin off stops
 * new work without hiding what it already produced.
 */
export function pluginCapabilities(
  modules: FrontendPluginModule[],
  plugins: PluginDto[],
): PluginCapabilities {
  const enabledIds = new Set(
    plugins
      .filter((plugin) => plugin.enabled && plugin.available !== false)
      .map((plugin) => plugin.id),
  );
  const enabledModules = modules.filter((module) =>
    enabledIds.has(module.manifest.id),
  );
  const artifactModule = (type: string) =>
    enabledModules.find(
      (entry) =>
        Boolean(entry.renderArtifact) &&
        entry.manifest.capabilities.artifactTypes.some(
          (artifactType) => artifactType.type === type,
        ),
    );
  return {
    renderArtifact: (context) =>
      artifactModule(context.artifact.type)?.renderArtifact?.(context) ?? null,
    renderInlineCode: (context) => {
      for (const module of enabledModules) {
        for (const renderer of module.inlineCodeRenderers ?? []) {
          if (
            !renderer.languages.includes(context.language.trim().toLowerCase())
          )
            continue;
          const rendered = renderer.render(context);
          if (rendered) return rendered;
        }
      }
      return null;
    },
    hasRendererForArtifact: (artifact) =>
      Boolean(artifactModule(artifact.type)),
    getThreadPanels: () =>
      enabledModules.flatMap((module) => module.threadPanels ?? []),
    // From the device's descriptors: a panel needs no Web module of its own.
    getWebPanels: () =>
      plugins
        .filter((plugin) => enabledIds.has(plugin.id))
        .flatMap((plugin) =>
          (plugin.capabilities?.webPanels ?? []).map((panel) => ({
            pluginId: plugin.id,
            id: panel.id,
            label: panel.label,
            icon: panel.icon,
          })),
        ),
    presentMessage: (context) => {
      for (const module of modules) {
        const presentation = module.presentMessage?.(context);
        if (presentation) return presentation;
      }
      return null;
    },
    renderActionOutput: (pluginId, context) =>
      modules
        .find((module) => module.manifest.id === pluginId)
        ?.renderActionOutput?.(context) ?? null,
  };
}

/**
 * Built-in plugins devices no longer ship. A device that has not updated yet
 * still lists them; they are dropped so they never show a switch that does
 * nothing. `remote-codex.deepseek-harness`: a DeepSeek Harness thread shows its
 * panel because it is one, so the plugin's per-conversation switch did nothing.
 */
const RETIRED_PLUGIN_IDS: ReadonlySet<string> = new Set([
  'remote-codex.deepseek-harness',
]);

/** A device's plugin list without the built-ins it no longer ships. */
export function withoutRetiredPlugins<T extends { id: string }>(
  plugins: readonly T[],
): T[] {
  return plugins.filter((plugin) => !RETIRED_PLUGIN_IDS.has(plugin.id));
}

export function mergePluginState(
  modules: FrontendPluginModule[],
  reported: PluginDto[],
): PluginDto[] {
  const serverPlugins = withoutRetiredPlugins(reported);
  const byId = new Map(serverPlugins.map((plugin) => [plugin.id, plugin]));
  const merged: PluginDto[] = modules.map((module) => ({
    // Keep the device's availability report (for example a missing harness).
    ...byId.get(module.manifest.id),
    ...module.manifest,
    capabilities: {
      ...module.manifest.capabilities,
      ...byId.get(module.manifest.id)?.capabilities,
    },
    enabled:
      byId.get(module.manifest.id)?.enabled ?? module.defaultEnabled ?? true,
    source: byId.get(module.manifest.id)?.source ?? 'builtin',
  }));
  const moduleIds = new Set(modules.map((module) => module.manifest.id));
  for (const plugin of serverPlugins) {
    if (!moduleIds.has(plugin.id)) {
      merged.push(plugin);
    }
  }
  return merged;
}

export function createDefaultPluginContextValue(
  modules: FrontendPluginModule[] = [],
): PluginContextValue {
  const plugins = mergePluginState(modules, []);
  return {
    plugins,
    loading: false,
    error: null,
    async refresh() {},
    async importPluginManifest() {},
    async setPluginEnabled() {},
    async setPluginDefaultEnabled() {},
    async uninstallPlugin() {},
    getSettingsSections: () => [],
    ...pluginCapabilities(modules, plugins),
    modules,
    adapter: {},
  };
}

export const PluginContext = createContext<PluginContextValue>(createDefaultPluginContextValue());
