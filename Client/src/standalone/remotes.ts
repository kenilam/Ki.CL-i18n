import {
  registerGlobalPlugins,
  type ModuleFederationRuntimePlugin,
} from '@module-federation/runtime';

import { UNITS } from './units';

const plugin: ModuleFederationRuntimePlugin = {
  name: 'standalone-units',
  beforeRegisterRemote: (args) => {
    const unit =
      UNITS[(args.remote.alias ?? args.remote.name) as keyof typeof UNITS];

    if (unit && 'entry' in args.remote) {
      args.remote.entry = `${unit.address}/client/remoteEntry.js`;
    }

    return args;
  },
};

export default function units(): ModuleFederationRuntimePlugin {
  registerGlobalPlugins([plugin]);

  return plugin;
}
