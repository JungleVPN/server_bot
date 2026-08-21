import { CreateHostCommand, GetAllHostsCommand } from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type HostsApi = {
  create(request: CreateHostCommand.Request): Promise<CreateHostCommand.Response['response']>;
  list(): Promise<GetAllHostsCommand.Response['response']>;
};

export function createHostsApi(http: HttpClient): HostsApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateHostCommand.url, request);
      return CreateHostCommand.ResponseSchema.parse(data).response;
    },
    list: async () => {
      const data = await http.get(GetAllHostsCommand.url);
      return GetAllHostsCommand.ResponseSchema.parse(data).response;
    },
  };
}
