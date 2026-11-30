import { F as FrontendPluginModule } from './plugin-types-Bdu-3UkT.js';
import 'react';
import '@pockymoe/shared';

declare const builtinFrontendPlugins: FrontendPluginModule[];

declare const CONTENT_QUALITY_PLUGIN_ID = "pockymoe.content-quality";

declare const DEEPSEEK_HARNESS_PLUGIN_ID = "remote-codex.deepseek-harness";
/** Thread panel the host renders for DeepSeek Harness threads only. */
declare const DEEPSEEK_HARNESS_PANEL_KIND = "harness:deepseek";

declare const PLANE_PLUGIN_ID = "pockymoe.plane";

export { CONTENT_QUALITY_PLUGIN_ID, DEEPSEEK_HARNESS_PANEL_KIND, DEEPSEEK_HARNESS_PLUGIN_ID, PLANE_PLUGIN_ID, builtinFrontendPlugins, builtinFrontendPlugins as defaultBuiltinFrontendPlugins };
