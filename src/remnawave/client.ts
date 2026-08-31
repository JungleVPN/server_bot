import { type ConfigProfilesApi, createConfigProfilesApi } from './config-profiles.js';
import { createHostsApi, type HostsApi } from './hosts.js';
import { createHttpClient } from './http.js';
import {
  createInternalSquadsApi,
  type InternalSquadsApi,
} from './internal-squads.js';
import { createKeygenApi, type KeygenApi } from './keygen.js';
import { createNodesApi, type NodesApi } from './nodes.js';
import {
  createSubscriptionTemplatesApi,
  type SubscriptionTemplatesApi,
} from './subscription-templates.js';
import { createUsersApi, type UsersApi } from './users.js';

export type RemnawaveClientConfig = {
  baseUrl: string;
  apiToken: string;
};

export type RemnawaveClient = {
  nodes: NodesApi;
  configProfiles: ConfigProfilesApi;
  keygen: KeygenApi;
  hosts: HostsApi;
  subscriptionTemplates: SubscriptionTemplatesApi;
  internalSquads: InternalSquadsApi;
  users: UsersApi;
};

export function createRemnawaveClient(config: RemnawaveClientConfig): RemnawaveClient {
  const http = createHttpClient(config.baseUrl, config.apiToken);

  return {
    nodes: createNodesApi(http),
    configProfiles: createConfigProfilesApi(http),
    keygen: createKeygenApi(http),
    hosts: createHostsApi(http),
    subscriptionTemplates: createSubscriptionTemplatesApi(http),
    internalSquads: createInternalSquadsApi(http),
    users: createUsersApi(http),
  };
}
