import { CreateHostCommand } from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type HostsApi = {
  create(request: CreateHostCommand.Request): Promise<CreateHostCommand.Response['response']>;
};

export function createHostsApi(http: HttpClient): HostsApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateHostCommand.url, request);
      return CreateHostCommand.ResponseSchema.parse(data).response;
    },
  };
}
