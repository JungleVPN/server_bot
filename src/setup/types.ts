export const SECURITY_LAYERS = ['DEFAULT', 'TLS', 'REALITY'] as const;
export type SecurityLayer = (typeof SECURITY_LAYERS)[number];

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
};

export type ConfigProfileConfig = {
  name: string;
  xrayConfig: Record<string, unknown>;
};

export type HostConfig = {
  remark: string;
  address: string;
  port: number;
  securityLayer: SecurityLayer;
  sni?: string;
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
  | 'node_name'
  | 'node_address'
  | 'node_port'
  | 'node_country'
  | 'config_profile_name'
  | 'config_profile_json'
  | 'host_remark'
  | 'host_address'
  | 'host_port'
  | 'host_security'
  | 'host_sni'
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
  currentHost?: Partial<HostConfig>;
};

export type WizardSession = {
  step: WizardStep;
  config: WizardConfig;
};
