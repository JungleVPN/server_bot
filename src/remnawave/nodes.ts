import {
  CreateNodeCommand,
  EnableNodeCommand,
  GetAllNodesCommand,
  RestartNodeCommand,
  UpdateNodeCommand,
} from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type NodesApi = {
  create(request: CreateNodeCommand.Request): Promise<CreateNodeCommand.Response['response']>;
  list(): Promise<GetAllNodesCommand.Response['response']>;
  enable(uuid: string): Promise<EnableNodeCommand.Response['response']>;
  update(request: UpdateNodeCommand.Request): Promise<UpdateNodeCommand.Response['response']>;
  restart(uuid: string): Promise<RestartNodeCommand.Response['response']>;
};

export function createNodesApi(http: HttpClient): NodesApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateNodeCommand.url, request);
      return CreateNodeCommand.ResponseSchema.parse(data).response;
    },
    list: async () => {
      const data = await http.get(GetAllNodesCommand.url);
      return GetAllNodesCommand.ResponseSchema.parse(data).response;
    },
    enable: async (uuid) => {
      const data = await http.post(EnableNodeCommand.url(uuid));
      return EnableNodeCommand.ResponseSchema.parse(data).response;
    },
    update: async (request) => {
      const data = await http.patch(UpdateNodeCommand.url, request);
      return UpdateNodeCommand.ResponseSchema.parse(data).response;
    },
    restart: async (uuid) => {
      const data = await http.post(RestartNodeCommand.url(uuid));
      return RestartNodeCommand.ResponseSchema.parse(data).response;
    },
  };
}
