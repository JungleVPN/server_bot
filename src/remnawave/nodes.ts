import {
  CreateNodeCommand,
  EnableNodeCommand,
  GetNodesCommand,
  RestartNodeCommand,
  UpdateNodeCommand,
} from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type NodesApi = {
  create(
    request: CreateNodeCommand.RequestBody,
  ): Promise<CreateNodeCommand.Response['response']>;
  ensureNode(
    request: CreateNodeCommand.RequestBody,
  ): Promise<CreateNodeCommand.Response['response']>;
  list(): Promise<GetNodesCommand.Response['response']>;
  enable(uuid: string): Promise<EnableNodeCommand.Response['response']>;
  update(
    request: UpdateNodeCommand.RequestBody,
  ): Promise<UpdateNodeCommand.Response['response']>;
  restart(uuid: string): Promise<void>;
};

function freeNodeName(base: string, existingNames: readonly string[]): string {
  const taken = new Set(existingNames.map((name) => name.toUpperCase()));
  if (!taken.has(base.toUpperCase())) return base;

  let count = 2;
  while (taken.has(`${base}-${count}`.toUpperCase())) count++;
  return `${base}-${count}`;
}

export function createNodesApi(http: HttpClient): NodesApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateNodeCommand.url, request);
      return CreateNodeCommand.ResponseSchema.parse(data).response;
    },
    ensureNode: async (request) => {
      const data = await http.get(GetNodesCommand.url);
      const nodes = GetNodesCommand.ResponseSchema.parse(data).response;
      const existing = nodes.find(
        (n) => n.address.toLowerCase() === request.address.toLowerCase(),
      );
      if (existing) return existing;

      const name = freeNodeName(
        request.name,
        nodes.map((n) => n.name),
      );
      const created = await http.post(CreateNodeCommand.url, { ...request, name });
      return CreateNodeCommand.ResponseSchema.parse(created).response;
    },
    list: async () => {
      const data = await http.get(GetNodesCommand.url);
      return GetNodesCommand.ResponseSchema.parse(data).response;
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
      await http.post(RestartNodeCommand.url(uuid));
    },
  };
}
