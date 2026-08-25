import { CreateHostCommand, GetHostsCommand } from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

type EnsureVirtualHostParams = {
  countryCode: string;
  remark: string;
  address: string;
  inbound: {
    configProfileUuid: string;
    configProfileInboundUuid: string;
  };
  xrayJsonTemplateUuid?: string | null;
};

export type HostsApi = {
  create(
    request: CreateHostCommand.RequestBody,
  ): Promise<CreateHostCommand.Response['response']>;
  list(): Promise<GetHostsCommand.Response['response']>;
  ensureVirtualHost(
    params: EnsureVirtualHostParams,
  ): Promise<CreateHostCommand.Response['response']>;
};

function virtualHostTag(countryCode: string): string {
  return `${countryCode.toUpperCase()}_VIRT`;
}

export function createHostsApi(http: HttpClient): HostsApi {
  const create = async (request: CreateHostCommand.RequestBody) => {
    const data = await http.post(CreateHostCommand.url, request);
    return CreateHostCommand.ResponseSchema.parse(data).response;
  };

  const list = async () => {
    const data = await http.get(GetHostsCommand.url);
    return GetHostsCommand.ResponseSchema.parse(data).response;
  };

  return {
    create,
    list,

    ensureVirtualHost: async ({ countryCode, remark, address, inbound, xrayJsonTemplateUuid }) => {
      const tag = virtualHostTag(countryCode);
      const hosts = await list();
      const existing = hosts.find((host) =>
        host.tags?.some((hostTag) => hostTag.toUpperCase() === tag),
      );
      if (existing) return existing;

      return create({
        remark,
        address,
        port: 443,
        inbound,
        fingerprint: 'firefox',
        overrideSniFromAddress: true,
        isHidden: false,
        isDisabled: false,
        tags: [tag],
        ...(xrayJsonTemplateUuid ? { xrayJsonTemplateUuid } : {}),
      });
    },
  };
}
