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

export type ProfileTransport = 'grpc' | 'raw';

export type ConfigProfileConfig = {
  name: string;
  transport?: ProfileTransport;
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

export type PanelSetupConfig = {
  panel: PanelConfig;
  node: NodeConfig;
  configProfile: ConfigProfileConfig;
  hosts: HostConfig[];
};

export type SetupConfig = PanelSetupConfig & {
  ssh: SshConfig;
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
  | 'node_transport'
  | 'host_more'
  | 'complete';

export type WizardConfig = {
  ssh?: Partial<SshConfig>;
  panel?: Partial<PanelConfig>;
  node?: Partial<NodeConfig>;
  configProfile?: Partial<ConfigProfileConfig>;
  hosts: HostConfig[];
  squads: SquadConfig[];
  serviceUser?: Partial<ServiceUserConfig>;
};

export type WizardMode = 'full' | 'remna';

export type WizardSession = {
  mode: WizardMode;
  step: WizardStep;
  config: WizardConfig;
};

export type ConfirmPhase = 'dns' | 'panel' | 'sshKey' | 'node' | 'selfsteal' | 'jungle';

export type ConfirmProgress = Partial<Record<ConfirmPhase, boolean>>;
