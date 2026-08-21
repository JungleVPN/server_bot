import type { NodeType } from './node-naming.js';

export type SshConfig = {
  host: string;
  port: number;
  username: string;
  password: string;
};

export type PanelConfig = {
  url: string;
  apiToken: string;
};

export type NodeConfig = {
  name: string;
  address: string;
  port: number;
  countryCode: string;
  type: NodeType;
};

export type ConfigProfileConfig = {
  name: string;
};

export type HostConfig = {
  remark: string;
  address: string;
};

export type SquadConfig = {
  name: string;
};

export type ServiceUserConfig = {
  create: boolean;
  username?: string;
};

export type SetupConfig = {
  ssh: SshConfig;
  panel: PanelConfig;
  node: NodeConfig;
  configProfile: ConfigProfileConfig;
  hosts: HostConfig[];
  squads: SquadConfig[];
  serviceUser: ServiceUserConfig;
};

export type WizardStep =
  | 'ssh_host'
  | 'ssh_port'
  | 'ssh_username'
  | 'ssh_password'
  | 'panel_url'
  | 'panel_token'
  | 'node_address'
  | 'node_port'
  | 'node_country'
  | 'node_type'
  | 'config_profile_name'
  | 'host_remark'
  | 'host_address'
  | 'host_more'
  | 'squad_prompt'
  | 'squad_name'
  | 'squad_more'
  | 'service_user_prompt'
  | 'service_user_name'
  | 'complete';

export type WizardConfig = {
  ssh?: Partial<SshConfig>;
  panel?: Partial<PanelConfig>;
  node?: Partial<NodeConfig>;
  configProfile?: Partial<ConfigProfileConfig>;
  hosts: HostConfig[];
  squads: SquadConfig[];
  serviceUser?: Partial<ServiceUserConfig>;
  currentHost?: { remark?: string; address?: string };
};

export type WizardSession = {
  step: WizardStep;
  config: WizardConfig;
};
