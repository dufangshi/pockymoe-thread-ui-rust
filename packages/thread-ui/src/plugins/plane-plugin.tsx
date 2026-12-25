import { translate } from '../i18n';
import type { FrontendPluginModule } from './plugin-types';
import { PlaneSettings } from './plane/PlaneSettings';

export const PLANE_PLUGIN_ID = 'pockymoe.plane';

// A device plugin (`capabilities.scopes: ["device"]`): it has device settings
// only, and no per-conversation switch.
export const planePlugin: FrontendPluginModule = {
  defaultEnabled: false,
  manifest: {
    id: PLANE_PLUGIN_ID,
    get name() { return translate('plane.name'); },
    version: '0.1.0',
    get description() { return translate('plane.description'); },
    remoteCodex: '>=0.14.8',
    capabilities: { artifactTypes: [], timelineRenderers: [], threadPanels: [] },
  },
  settingsSections: [{
    id: 'plane',
    get label() { return translate('plane.name'); },
    get description() { return translate('plane.description'); },
    render: context => <PlaneSettings {...context} />,
  }],
};
