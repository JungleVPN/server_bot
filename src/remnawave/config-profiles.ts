import { randomBytes } from 'node:crypto';
import {
  CreateConfigProfileCommand,
  GenerateX25519Command,
  GetConfigProfilesCommand,
  GetInboundsByProfileUuidCommand,
} from '@remnawave/backend-contract';
import {
  getBridgeTemplate,
  getRawTemplate,
  getTemplate,
  getVirtualTemplate,
} from '../profile-config/template.js';
import { derivePublicKey } from '../profile-config/x25519.js';
import type { HttpClient } from './http.js';

type ProfileTransport = 'grpc' | 'raw';

type CreateFromTemplateParams = {
  profileName: string;
  nodeAddress: string;
  serverNames: string[];
  transport?: ProfileTransport;
};

type EnsureBridgeProfileParams = {
  countryCode: string;
  nodeAddress: string;
  serverNames: string[];
  // raw config of the CC_PRIMARY profile, as returned by the panel
  primaryConfig: unknown;
  // service user's vless id used to authenticate against the primary node
  vlessId: string;
};

type VirtualProfileResult = { uuid: string; name: string };

type PrimaryRealityDetails = { address: string; shortId: string; privateKey: string };

function extractPrimaryRealityDetails(config: unknown): PrimaryRealityDetails | null {
  if (typeof config !== 'object' || config === null) return null;

  const inbounds = (config as { inbounds?: unknown }).inbounds;
  if (!Array.isArray(inbounds) || inbounds.length === 0) return null;

  const inbound = inbounds[0] as Record<string, unknown>;
  const streamSettings = inbound.streamSettings as Record<string, unknown> | undefined;
  const realitySettings = streamSettings?.realitySettings as Record<string, unknown> | undefined;
  const shortIds = realitySettings?.shortIds;
  const privateKey = realitySettings?.privateKey;
  const address = inbound.listen;

  if (
    typeof address !== 'string' ||
    typeof privateKey !== 'string' ||
    !Array.isArray(shortIds) ||
    typeof shortIds[0] !== 'string'
  ) {
    return null;
  }

  return { address, shortId: shortIds[0], privateKey };
}

export type ConfigProfilesApi = {
  create(
    request: CreateConfigProfileCommand.RequestBody,
  ): Promise<CreateConfigProfileCommand.Response['response']>;
  createFromTemplate(
    params: CreateFromTemplateParams,
  ): Promise<CreateConfigProfileCommand.Response['response']>;
  listAll(): Promise<GetConfigProfilesCommand.Response['response']['configProfiles']>;
  getInboundUuids(profileUuid: string): Promise<string[]>;
  ensureVirtualProfile(countryCode: string): Promise<VirtualProfileResult>;
  ensureBridgeProfile(
    params: EnsureBridgeProfileParams,
  ): Promise<CreateConfigProfileCommand.Response['response']>;
};

function generateShortIds(count: number): string[] {
  return Array.from({ length: count }, () => randomBytes(8).toString('hex'));
}

export function createConfigProfilesApi(http: HttpClient): ConfigProfilesApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateConfigProfileCommand.url, request);
      return CreateConfigProfileCommand.ResponseSchema.parse(data).response;
    },

    createFromTemplate: async ({ profileName, nodeAddress, serverNames, transport = 'grpc' }) => {
      const listData = await http.get(GetConfigProfilesCommand.url);
      const { configProfiles } = GetConfigProfilesCommand.ResponseSchema.parse(listData).response;
      const existing = configProfiles.find(
        (p) => p.name.toUpperCase() === profileName.toUpperCase(),
      );
      if (existing) return existing;

      const keysData = await http.get(GenerateX25519Command.url);
      const { keypairs } = GenerateX25519Command.ResponseSchema.parse(keysData).response;
      const { privateKey } = keypairs[0];

      const buildTemplate = transport === 'raw' ? getRawTemplate : getTemplate;
      const config = buildTemplate({
        tag: profileName,
        listen: nodeAddress,
        shortIds: generateShortIds(3),
        privateKey,
        serverNames,
      });

      const data = await http.post(CreateConfigProfileCommand.url, { name: profileName, config });
      return CreateConfigProfileCommand.ResponseSchema.parse(data).response;
    },

    listAll: async () => {
      const data = await http.get(GetConfigProfilesCommand.url);
      return GetConfigProfilesCommand.ResponseSchema.parse(data).response.configProfiles;
    },

    getInboundUuids: async (profileUuid) => {
      const data = await http.get(GetInboundsByProfileUuidCommand.url(profileUuid));
      const { inbounds } = GetInboundsByProfileUuidCommand.ResponseSchema.parse(data).response;
      return inbounds.map((inbound) => inbound.uuid);
    },

    ensureVirtualProfile: async (countryCode) => {
      const name = `${countryCode}_VIRT`;

      const listData = await http.get(GetConfigProfilesCommand.url);
      const { configProfiles } = GetConfigProfilesCommand.ResponseSchema.parse(listData).response;
      const existing = configProfiles.find((p) => p.name.toUpperCase() === name.toUpperCase());
      if (existing) return existing;

      const keysData = await http.get(GenerateX25519Command.url);
      const { keypairs } = GenerateX25519Command.ResponseSchema.parse(keysData).response;
      const { privateKey } = keypairs[0];

      const config = getVirtualTemplate({
        countryCode,
        shortIds: generateShortIds(3),
        privateKey,
      });

      const data = await http.post(CreateConfigProfileCommand.url, { name, config });
      return CreateConfigProfileCommand.ResponseSchema.parse(data).response;
    },

    ensureBridgeProfile: async ({
      countryCode,
      nodeAddress,
      serverNames,
      primaryConfig,
      vlessId,
    }) => {
      const name = `${countryCode}_BRIDGE`;

      const listData = await http.get(GetConfigProfilesCommand.url);
      const { configProfiles } = GetConfigProfilesCommand.ResponseSchema.parse(listData).response;
      const existing = configProfiles.find((p) => p.name.toUpperCase() === name.toUpperCase());
      if (existing) return existing;

      const primary = extractPrimaryRealityDetails(primaryConfig);
      if (!primary) {
        throw new Error(`Primary profile config for "${countryCode}" is missing reality settings`);
      }

      const keysData = await http.get(GenerateX25519Command.url);
      const { keypairs } = GenerateX25519Command.ResponseSchema.parse(keysData).response;
      const { privateKey } = keypairs[0];

      const config = getBridgeTemplate({
        tag: name,
        listen: nodeAddress,
        shortIds: generateShortIds(3),
        privateKey,
        serverNames,
        bridge: {
          countryCode,
          vlessId,
          primaryAddress: primary.address,
          primaryShortId: primary.shortId,
          primaryPublicKey: derivePublicKey(primary.privateKey),
        },
      });

      const data = await http.post(CreateConfigProfileCommand.url, { name, config });
      return CreateConfigProfileCommand.ResponseSchema.parse(data).response;
    },
  };
}
