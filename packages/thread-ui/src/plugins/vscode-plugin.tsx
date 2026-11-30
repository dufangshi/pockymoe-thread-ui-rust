import { translate } from '../i18n';
import type { FrontendPluginModule } from './plugin-types';
import { VsCodeSettings } from './VsCodeSettings';

export const VSCODE_PLUGIN_ID = 'pockymoe.vscode';

// The dock panel itself comes from the device (`capabilities.webPanels`); the
// host embeds it. This module only adds its device settings.
export const vscodePlugin: FrontendPluginModule = {
  defaultEnabled: false,
  manifest: {
    id: VSCODE_PLUGIN_ID,
    name: 'VS Code',
    version: '0.1.0',
    get description() { return translate('vscodeServer.description'); },
    remoteCodex: '>=0.14.6',
    capabilities: { artifactTypes: [], timelineRenderers: [], threadPanels: [] },
  },
  settingsSections: [{
    id: 'editor',
    get label() { return translate('vscodeServer.name'); },
    get description() { return translate('vscodeServer.description'); },
    render: context => <VsCodeSettings {...context} />,
  }],
};
