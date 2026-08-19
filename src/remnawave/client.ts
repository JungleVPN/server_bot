import { type ConfigProfilesApi, createConfigProfilesApi } from './config-profiles.js';
import { createHttpClient } from './http.js';
import { createNodesApi, type NodesApi } from './nodes.js';

export type RemnawaveClientConfig = {
  baseUrl: string;
  apiToken: string;
};

export type RemnawaveClient = {
  nodes: NodesApi;
  configProfiles: ConfigProfilesApi;
};

export function createRemnawaveClient(config: RemnawaveClientConfig): RemnawaveClient {
  const http = createHttpClient(config.baseUrl, config.apiToken);

  return {
    nodes: createNodesApi(http),
    configProfiles: createConfigProfilesApi(http),
  };
}
