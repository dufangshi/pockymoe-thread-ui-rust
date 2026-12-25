import { translate, useI18n } from '../i18n';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type {
  ImportPluginInput,
  PluginDto,
  PluginRunDto,
  UpdatePluginInput,
} from '@pockymoe/shared';
import {
  PluginContext,
  mergePluginState,
  pluginCapabilities,
  type PluginContextValue,
} from './plugin-context';
import type {
  FrontendPluginModule,
  PluginSettingsSnapshot,
  PluginSettingsContribution,
  ThreadPluginAdapter,
  UpstreamConnectionHost,
} from './plugin-types';

export interface PluginProviderAdapter {
  connections?: UpstreamConnectionHost;
  /** Per-conversation plugin switches and settings, when the device supports them. */
  threads?: ThreadPluginAdapter;
  loadPluginSettings?: (pluginId: string) => Promise<PluginSettingsSnapshot>;
  savePluginSettings?: (pluginId: string, settings: PluginSettingsSnapshot) => Promise<PluginSettingsSnapshot>;
  fetchPlugins?: () => Promise<PluginDto[]> | PluginDto[];
  importPlugin?: (input: ImportPluginInput) => Promise<PluginDto> | PluginDto;
  updatePlugin?: (
    pluginId: string,
    input: UpdatePluginInput,
  ) => Promise<PluginDto> | PluginDto;
  deletePlugin?: (pluginId: string) => Promise<PluginDto> | PluginDto;
  /** Installed plugins: run a device-scope action (the settings panel calls `status`). */
  runPluginAction?: (pluginId: string, action: string, input?: unknown) => Promise<{ output: unknown }>;
  fetchPluginRuns?: (pluginId: string) => Promise<PluginRunDto[]>;
}

const DEFAULT_PLUGIN_PROVIDER_ADAPTER: PluginProviderAdapter = {};
const DEFAULT_BUILTIN_PLUGINS: FrontendPluginModule[] = [];

function PluginSettingsSection({ section, pluginId, plugin, adapter, onSaved }: {
  section: PluginSettingsContribution;
  pluginId: string;
  plugin: PluginDto;
  adapter: PluginProviderAdapter;
  onSaved: () => void;
}) {
  // A getter keeps the descriptor current without rebuilding the context, which
  // would reload the form (and drop unsaved edits) on every switch change.
  const current = useRef(plugin);
  current.current = plugin;
  const context = useMemo(() => ({
    pluginId,
    load: () => adapter.loadPluginSettings!(pluginId),
    save: async (settings: PluginSettingsSnapshot) => {
      const saved = await adapter.savePluginSettings!(pluginId, settings);
      onSaved();
      return saved;
    },
    ...(adapter.connections ? { connections: adapter.connections } : {}),
    get plugin() { return current.current; },
  }), [adapter, pluginId, onSaved]);
  return section.render(context);
}

interface ScopePlugins { plugins: PluginDto[]; settingsPluginIds: Set<string>; devicePluginsKnown: boolean }

export function PluginProvider({
  adapter = DEFAULT_PLUGIN_PROVIDER_ADAPTER,
  builtinPlugins = DEFAULT_BUILTIN_PLUGINS,
  initialPlugins,
  scope = null,
  children,
}: {
  adapter?: PluginProviderAdapter;
  builtinPlugins?: FrontendPluginModule[];
  /** Previously cached device plugins so remounting a panel renders them at once. */
  initialPlugins?: PluginDto[] | undefined;
  /**
   * Whose plugins these are (a device). Moving to another scope swaps the plugin
   * state in place, from what that scope last answered, instead of remounting
   * the app under the provider (which blanked the page between devices).
   */
  scope?: string | null;
  children: ReactNode;
}) {
  useI18n();
  const [plugins, setPlugins] = useState<PluginDto[]>(() =>
    mergePluginState(builtinPlugins, initialPlugins ?? []),
  );
  const [settingsPluginIds, setSettingsPluginIds] = useState<Set<string>>(() =>
    new Set((initialPlugins ?? []).filter(plugin => plugin.available !== false).map(plugin => plugin.id)),
  );
  const known = useRef(new Map<string | null, ScopePlugins>());
  const current = useRef({ scope, adapter });
  current.current = { scope, adapter };
  // Bumped after device-wide settings are saved, so conversation scopes that inherit
  // them can refresh without depending on adapter identity.
  const [settingsVersion, setSettingsVersion] = useState(0);
  const settingsSaved = useCallback(() => setSettingsVersion(value => value + 1), []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True only once the device answered with its plugins; module defaults alone
  // (for example when a view-only share cannot read them) are not authoritative.
  const [devicePluginsKnown, setDevicePluginsKnown] = useState(Boolean(initialPlugins));
  // Another scope: show what it answered last (or the built-in defaults) until it
  // answers again; never the previous device's plugins.
  const [shownScope, setShownScope] = useState(scope);
  if (shownScope !== scope) {
    known.current.set(shownScope, { plugins, settingsPluginIds, devicePluginsKnown });
    const next = known.current.get(scope);
    setShownScope(scope);
    setPlugins(next?.plugins ?? mergePluginState(builtinPlugins, []));
    setSettingsPluginIds(next?.settingsPluginIds ?? new Set());
    setDevicePluginsKnown(next?.devicePluginsKnown ?? false);
    setError(null);
  }

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    // An answer that arrives after a move to another scope is that scope's no longer.
    const stale = () => current.current.adapter !== adapter;
    try {
      const serverPlugins = adapter.fetchPlugins
        ? await adapter.fetchPlugins()
        : [];
      if (stale()) return;
      setPlugins(mergePluginState(builtinPlugins, serverPlugins));
      setSettingsPluginIds(new Set(serverPlugins.filter(plugin => plugin.available !== false).map(plugin => plugin.id)));
      setDevicePluginsKnown(Boolean(adapter.fetchPlugins));
    } catch (err) {
      if (stale()) return;
      setDevicePluginsKnown(false);
      setError(err instanceof Error ? err.message : translate("workbench.unableToLoadPlugins"));
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [adapter, builtinPlugins]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setPluginEnabled = useCallback(
    async (pluginId: string, enabled: boolean) => {
      let previousEnabled: boolean | undefined;
      setError(null);
      setPlugins((current) =>
        current.map((plugin) => {
          if (plugin.id !== pluginId) {
            return plugin;
          }
          previousEnabled = plugin.enabled;
          return { ...plugin, enabled };
        }),
      );

      if (!adapter.updatePlugin) {
        return;
      }

      try {
        const updated = await adapter.updatePlugin(pluginId, { enabled });
        setPlugins((current) =>
          current.map((plugin) => (plugin.id === updated.id ? updated : plugin)),
        );
      } catch (err) {
        if (previousEnabled !== undefined) {
          setPlugins((current) =>
            current.map((plugin) =>
              plugin.id === pluginId && plugin.enabled === enabled
                ? { ...plugin, enabled: previousEnabled! }
                : plugin,
            ),
          );
        }
        setError(err instanceof Error ? err.message : translate("workbench.unableToUpdatePlugin"));
        throw err;
      }
    },
    [adapter],
  );

  const setPluginDefaultEnabled = useCallback(
    async (pluginId: string, defaultEnabled: boolean) => {
      const previous = plugins.find((plugin) => plugin.id === pluginId)?.defaultEnabled;
      setError(null);
      setPlugins((current) => current.map((plugin) => (plugin.id === pluginId ? { ...plugin, defaultEnabled } : plugin)));
      if (!adapter.updatePlugin) return;
      try {
        const updated = await adapter.updatePlugin(pluginId, { defaultEnabled });
        setPlugins((current) => current.map((plugin) => (plugin.id === updated.id ? updated : plugin)));
      } catch (err) {
        setPlugins((current) => current.map((plugin) => (plugin.id === pluginId && plugin.defaultEnabled === defaultEnabled ? { ...plugin, defaultEnabled: previous } : plugin)));
        setError(err instanceof Error ? err.message : translate("workbench.unableToUpdatePlugin"));
        throw err;
      }
    },
    [adapter, plugins],
  );

  const importPluginManifest = useCallback(
    async (input: ImportPluginInput) => {
      if (!adapter.importPlugin) {
        throw new Error(translate("workbench.pluginImportIsNotAvailable"));
      }

      const imported = await adapter.importPlugin(input);
      setSettingsPluginIds(current => new Set([...current, imported.id]));
      setPlugins((current) => {
        const next = current.filter((plugin) => plugin.id !== imported.id);
        return [...next, imported];
      });
    },
    [adapter],
  );

  const uninstallPlugin = useCallback(
    async (pluginId: string) => {
      if (!adapter.deletePlugin) {
        throw new Error(translate("workbench.pluginUninstallIsNotAvailable"));
      }

      const removed = await adapter.deletePlugin(pluginId);
      setSettingsPluginIds(current => new Set([...current].filter(id => id !== removed.id)));
      setPlugins((current) =>
        current.filter((plugin) => plugin.id !== removed.id),
      );
    },
    [adapter],
  );

  const capabilities = useMemo(
    () => pluginCapabilities(builtinPlugins, plugins),
    [builtinPlugins, plugins],
  );

  const getSettingsSections = useCallback((pluginId?: string) => builtinPlugins.flatMap(module => {
    if (pluginId !== undefined && module.manifest.id !== pluginId) return [];
    const devicePlugin = plugins.find(plugin => plugin.id === module.manifest.id);
    const browser = devicePlugin?.enabled && devicePlugin.available !== false
      ? (module.browserSettingsSections ?? []).map(section => ({
        id: `plugin:${module.manifest.id}:${section.id}`,
        label: section.label,
        ...(section.description ? { description: section.description } : {}),
        content: section.render(),
      }))
      : [];
    if (!adapter.loadPluginSettings || !adapter.savePluginSettings) return browser;
    if (!settingsPluginIds.has(module.manifest.id) || !devicePlugin || devicePlugin.available === false) return browser;
    return [...browser, ...(module.settingsSections ?? []).map(section => ({
      id: `plugin:${module.manifest.id}:${section.id}`,
      label: section.label,
      description: section.description,
      content: <PluginSettingsSection section={section} pluginId={module.manifest.id} plugin={devicePlugin} adapter={adapter} onSaved={settingsSaved} />,
    }))];
  }), [adapter, builtinPlugins, plugins, settingsPluginIds, settingsSaved]);

  const value = useMemo<PluginContextValue>(
    () => ({
      plugins,
      loading,
      error,
      refresh,
      importPluginManifest,
      setPluginEnabled,
      setPluginDefaultEnabled,
      uninstallPlugin,
      getSettingsSections,
      ...capabilities,
      modules: builtinPlugins,
      adapter,
      settingsVersion,
      devicePluginsKnown,
    }),
    [
      adapter,
      builtinPlugins,
      capabilities,
      devicePluginsKnown,
      error,
      getSettingsSections,
      importPluginManifest,
      loading,
      plugins,
      refresh,
      setPluginEnabled,
      setPluginDefaultEnabled,
      settingsVersion,
      uninstallPlugin,
    ],
  );

  return (
    <PluginContext.Provider value={value}>
      {children}
    </PluginContext.Provider>
  );
}
