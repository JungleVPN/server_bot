import { CreateHostCommand, GetHostsCommand } from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type HostsApi = {
  create(
    request: CreateHostCommand.RequestBody,
  ): Promise<CreateHostCommand.Response['response']>;
  list(): Promise<GetHostsCommand.Response['response']>;
};

export function createHostsApi(http: HttpClient): HostsApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateHostCommand.url, request);
      return CreateHostCommand.ResponseSchema.parse(data).response;
    },
    list: async () => {
      const data = await http.get(GetHostsCommand.url);
      return GetHostsCommand.ResponseSchema.parse(data).response;
    },
  };
}
