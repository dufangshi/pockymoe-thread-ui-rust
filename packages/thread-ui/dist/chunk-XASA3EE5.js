import {
  translate
} from "./chunk-XKTYJBX5.js";

// src/plugins/plugin-context.ts
import { createContext } from "react";
function pluginCapabilities(modules, plugins) {
  const enabledIds = new Set(
    plugins.filter((plugin) => plugin.enabled && plugin.available !== false).map((plugin) => plugin.id)
  );
  const enabledModules = modules.filter(
    (module) => enabledIds.has(module.manifest.id)
  );
  const artifactModule = (type) => enabledModules.find(
    (entry) => Boolean(entry.renderArtifact) && entry.manifest.capabilities.artifactTypes.some(
      (artifactType) => artifactType.type === type
    )
  );
  return {
    renderArtifact: (context) => artifactModule(context.artifact.type)?.renderArtifact?.(context) ?? null,
    renderInlineCode: (context) => {
      for (const module of enabledModules) {
        for (const renderer of module.inlineCodeRenderers ?? []) {
          if (!renderer.languages.includes(context.language.trim().toLowerCase()))
            continue;
          const rendered = renderer.render(context);
          if (rendered) return rendered;
        }
      }
      return null;
    },
    hasRendererForArtifact: (artifact) => Boolean(artifactModule(artifact.type)),
    getThreadPanels: () => enabledModules.flatMap((module) => module.threadPanels ?? []),
    // From the device's descriptors: a panel needs no Web module of its own.
    getWebPanels: () => plugins.filter((plugin) => enabledIds.has(plugin.id)).flatMap(
      (plugin) => (plugin.capabilities?.webPanels ?? []).map((panel) => ({
        pluginId: plugin.id,
        id: panel.id,
        label: panel.label,
        icon: panel.icon
      }))
    ),
    presentMessage: (context) => {
      for (const module of modules) {
        const presentation = module.presentMessage?.(context);
        if (presentation) return presentation;
      }
      return null;
    },
    renderActionOutput: (pluginId, context) => modules.find((module) => module.manifest.id === pluginId)?.renderActionOutput?.(context) ?? null
  };
}
var RETIRED_PLUGIN_IDS = /* @__PURE__ */ new Set([
  "remote-codex.deepseek-harness"
]);
function withoutRetiredPlugins(plugins) {
  return plugins.filter((plugin) => !RETIRED_PLUGIN_IDS.has(plugin.id));
}
function mergePluginState(modules, reported) {
  const serverPlugins = withoutRetiredPlugins(reported);
  const byId = new Map(serverPlugins.map((plugin) => [plugin.id, plugin]));
  const merged = modules.map((module) => ({
    // Keep the device's availability report (for example a missing harness).
    ...byId.get(module.manifest.id),
    ...module.manifest,
    capabilities: {
      ...module.manifest.capabilities,
      ...byId.get(module.manifest.id)?.capabilities
    },
    enabled: byId.get(module.manifest.id)?.enabled ?? module.defaultEnabled ?? true,
    source: byId.get(module.manifest.id)?.source ?? "builtin"
  }));
  const moduleIds = new Set(modules.map((module) => module.manifest.id));
  for (const plugin of serverPlugins) {
    if (!moduleIds.has(plugin.id)) {
      merged.push(plugin);
    }
  }
  return merged;
}
function createDefaultPluginContextValue(modules = []) {
  const plugins = mergePluginState(modules, []);
  return {
    plugins,
    loading: false,
    error: null,
    async refresh() {
    },
    async importPluginManifest() {
    },
    async setPluginEnabled() {
    },
    async setPluginDefaultEnabled() {
    },
    async uninstallPlugin() {
    },
    getSettingsSections: () => [],
    ...pluginCapabilities(modules, plugins),
    modules,
    adapter: {}
  };
}
var PluginContext = createContext(createDefaultPluginContextValue());

// src/plugins/ThreadPluginScope.tsx
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { jsx } from "react/jsx-runtime";
function errorStatus(error) {
  if (!error || typeof error !== "object") return void 0;
  if ("statusCode" in error && typeof error.statusCode === "number")
    return error.statusCode;
  if ("status" in error && typeof error.status === "number")
    return error.status;
  return void 0;
}
function useDevicePlugins() {
  const context = useContext(PluginContext);
  return context.device ?? context;
}
function ThreadPluginScope({
  threadId,
  adapter,
  children
}) {
  const parent = useContext(PluginContext);
  const device = parent.device ?? parent;
  const threadsRef = useRef(adapter ?? device.adapter?.threads);
  threadsRef.current = adapter ?? device.adapter?.threads;
  const supported = Boolean(threadsRef.current);
  const [stored, setLoaded] = useState({
    threadId,
    status: supported ? "loading" : "unsupported",
    plugins: [],
    error: null
  });
  const loaded = stored.threadId === threadId ? stored : { status: supported ? "loading" : "unsupported", plugins: [], error: null };
  const [pluginErrors, setPluginErrors] = useState({});
  const [pending, setPending] = useState({});
  const [scopeOf, setScopeOf] = useState(threadId);
  if (scopeOf !== threadId) {
    setScopeOf(threadId);
    setPluginErrors({});
    setPending({});
  }
  const request = useRef(0);
  const reload = useCallback(async () => {
    const threads = threadsRef.current;
    if (!threads) {
      setLoaded({ threadId, status: "unsupported", plugins: [], error: null });
      return;
    }
    const id = ++request.current;
    setLoaded((current) => current.threadId === threadId ? { ...current, status: "loading", error: null } : { threadId, status: "loading", plugins: [], error: null });
    try {
      const plugins2 = await threads.fetchPlugins(threadId);
      if (id !== request.current) return;
      setLoaded({
        threadId,
        status: "ready",
        plugins: Array.isArray(plugins2) ? withoutRetiredPlugins(plugins2) : [],
        error: null
      });
    } catch (error) {
      if (id !== request.current) return;
      const status = errorStatus(error);
      setLoaded({
        threadId,
        status: status === 404 || status === 405 ? "unsupported" : status === 401 || status === 403 ? "forbidden" : "error",
        plugins: [],
        error: error instanceof Error && error.message ? error.message : translate("settings.threadPluginsLoadFailed")
      });
    }
  }, [supported, threadId]);
  useEffect(() => {
    void reload();
    return () => {
      ++request.current;
    };
  }, [reload]);
  const sameDevice = !adapter;
  const gateByDevice = sameDevice && device.devicePluginsKnown === true;
  const deviceState = sameDevice ? `${device.plugins.map((plugin) => `${plugin.id}:${plugin.enabled}`).join("|")}#${device.settingsVersion ?? 0}` : "";
  const seenDeviceState = useRef(deviceState);
  useEffect(() => {
    if (seenDeviceState.current === deviceState) return;
    seenDeviceState.current = deviceState;
    void reload();
  }, [deviceState, reload]);
  const failed = useCallback((pluginId, error) => {
    const conflict = errorStatus(error) === 409;
    setPluginErrors((current) => ({
      ...current,
      [pluginId]: {
        conflict,
        message: conflict ? translate("settings.threadPluginsConflict") : error instanceof Error && error.message ? error.message : translate("settings.threadPluginsSaveFailed")
      }
    }));
  }, []);
  const change = useCallback(
    async (pluginId, build, optimistic) => {
      const threads = threadsRef.current;
      if (!threads) return;
      const before = loaded.plugins;
      setPending((current) => ({ ...current, [pluginId]: true }));
      setPluginErrors(({ [pluginId]: _, ...rest }) => rest);
      if (optimistic)
        setLoaded((current) => ({
          ...current,
          plugins: current.plugins.map(
            (plugin) => plugin.id === pluginId ? optimistic(plugin) : plugin
          )
        }));
      try {
        const snapshot = await threads.loadSettings(threadId, pluginId);
        await threads.saveSettings(threadId, pluginId, build(snapshot));
        await reload();
      } catch (error) {
        setLoaded((current) => ({ ...current, plugins: before }));
        failed(pluginId, error);
      } finally {
        setPending(({ [pluginId]: _, ...rest }) => rest);
      }
    },
    [threadId, loaded.plugins, reload, failed]
  );
  const setEnabledOverride = useCallback(
    (pluginId, enabled) => change(
      pluginId,
      (snapshot) => ({
        revision: snapshot.revision,
        enabled,
        values: snapshot.values
      }),
      (plugin) => ({
        ...plugin,
        enabledOverride: enabled,
        // A conversation can never switch on what the device has off.
        enabled: plugin.globalEnabled && (enabled ?? plugin.defaultEnabled ?? true)
      })
    ),
    [change]
  );
  const resetSettings = useCallback(
    (pluginId) => change(pluginId, (snapshot) => ({
      revision: snapshot.revision,
      enabled: snapshot.enabled,
      values: null
    })),
    [change]
  );
  const loadSettings = useCallback(
    (pluginId) => {
      const threads = threadsRef.current;
      if (!threads) return Promise.reject(new Error("unsupported"));
      return threads.loadSettings(threadId, pluginId);
    },
    [threadId]
  );
  const saveSettings = useCallback(
    async (pluginId, input) => {
      const threads = threadsRef.current;
      if (!threads) throw new Error("unsupported");
      const saved = await threads.saveSettings(threadId, pluginId, input);
      void reload();
      return saved;
    },
    [threadId, reload]
  );
  const plugins = useMemo(() => {
    if (loaded.status !== "ready") return device.plugins;
    const scoped = new Map(loaded.plugins.map((plugin) => [plugin.id, plugin]));
    const merged = device.plugins.map((plugin) => {
      const own = scoped.get(plugin.id);
      if (!own) return plugin;
      return {
        ...plugin,
        ...own,
        enabled: gateByDevice ? plugin.enabled && own.enabled : own.enabled
      };
    });
    const known = new Set(device.plugins.map((plugin) => plugin.id));
    return [
      ...merged,
      ...loaded.plugins.filter((plugin) => !known.has(plugin.id))
    ];
  }, [device.plugins, loaded, gateByDevice]);
  const thread = useMemo(
    () => ({
      threadId,
      status: loaded.status,
      plugins: loaded.plugins,
      error: loaded.error,
      pluginErrors,
      pending,
      reload,
      setEnabledOverride,
      resetSettings,
      loadSettings,
      saveSettings
    }),
    [
      threadId,
      loaded,
      pluginErrors,
      pending,
      reload,
      setEnabledOverride,
      resetSettings,
      loadSettings,
      saveSettings
    ]
  );
  const value = useMemo(
    () => ({
      ...device,
      plugins,
      ...pluginCapabilities(device.modules ?? [], plugins),
      device,
      thread
    }),
    [device, plugins, thread]
  );
  return /* @__PURE__ */ jsx(PluginContext.Provider, { value, children });
}

// src/components/shell/terminalPreferences.ts
import { useSyncExternalStore } from "react";
var DEFAULT_TERMINAL_PREFERENCES = {
  copyOnSelect: true,
  allowProgramClipboard: true,
  ctrlV: "smart",
  rightClick: "menu",
  pasteWarning: true
};
var STORAGE_KEY = "pockymoe.terminal";
var listeners = /* @__PURE__ */ new Set();
var cached = null;
function read() {
  if (cached) return cached;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
  }
  const value = { ...DEFAULT_TERMINAL_PREFERENCES };
  if (typeof stored.allowProgramClipboard === "boolean") value.allowProgramClipboard = stored.allowProgramClipboard;
  if (typeof stored.copyOnSelect === "boolean") value.copyOnSelect = stored.copyOnSelect;
  if (stored.ctrlV === "smart" || stored.ctrlV === "paste") value.ctrlV = stored.ctrlV;
  if (stored.rightClick === "menu" || stored.rightClick === "copyPaste") value.rightClick = stored.rightClick;
  if (typeof stored.pasteWarning === "boolean") value.pasteWarning = stored.pasteWarning;
  cached = value;
  return value;
}
function subscribe(listener) {
  listeners.add(listener);
  const storage = (event) => {
    if (event.key !== STORAGE_KEY) return;
    cached = null;
    listener();
  };
  window.addEventListener("storage", storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", storage);
  };
}
function terminalPreferences() {
  return read();
}
function setTerminalPreferences(change) {
  cached = { ...read(), ...change };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  } catch {
  }
  for (const listener of listeners) listener();
}
function useTerminalPreferences() {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_TERMINAL_PREFERENCES);
}

export {
  pluginCapabilities,
  mergePluginState,
  createDefaultPluginContextValue,
  PluginContext,
  useDevicePlugins,
  ThreadPluginScope,
  terminalPreferences,
  setTerminalPreferences,
  useTerminalPreferences
};
