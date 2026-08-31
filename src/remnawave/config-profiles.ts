import { randomBytes } from 'node:crypto';
import {
  CreateConfigProfileCommand,
  GenerateX25519Command,
  GetConfigProfilesCommand,
  GetInboundsByProfileUuidCommand,
} from '@remnawave/backend-contract';
import { getTemplate, getVirtualTemplate } from '../profile-config/template.js';
import type { HttpClient } from './http.js';

type CreateFromTemplateParams = {
  profileName: string;
  nodeAddress: string;
  serverNames: string[];
};

type VirtualProfileResult = { uuid: string; name: string };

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

    createFromTemplate: async ({ profileName, nodeAddress, serverNames }) => {
      const listData = await http.get(GetConfigProfilesCommand.url);
      const { configProfiles } = GetConfigProfilesCommand.ResponseSchema.parse(listData).response;
      const existing = configProfiles.find(
        (p) => p.name.toUpperCase() === profileName.toUpperCase(),
      );
      if (existing) return existing;

      const keysData = await http.get(GenerateX25519Command.url);
      const { keypairs } = GenerateX25519Command.ResponseSchema.parse(keysData).response;
      const { privateKey } = keypairs[0];

      const config = getTemplate({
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
  };
}
