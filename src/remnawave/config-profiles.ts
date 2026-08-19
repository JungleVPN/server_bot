import {
  CreateConfigProfileCommand,
  GetSnippetsCommand,
} from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

type CreateFromSnippetParams = {
  snippetName: string;
  profileName: string;
};

export type ConfigProfilesApi = {
  create(
    request: CreateConfigProfileCommand.Request,
  ): Promise<CreateConfigProfileCommand.Response['response']>;
  createFromSnippet(
    params: CreateFromSnippetParams,
  ): Promise<CreateConfigProfileCommand.Response['response']>;
};

export function createConfigProfilesApi(http: HttpClient): ConfigProfilesApi {
  return {
    create: async (request) => {
      const data = await http.post(CreateConfigProfileCommand.url, request);
      return CreateConfigProfileCommand.ResponseSchema.parse(data).response;
    },

    createFromSnippet: async ({ snippetName, profileName }) => {
      const data = await http.get(GetSnippetsCommand.url);
      const { snippets } = GetSnippetsCommand.ResponseSchema.parse(data).response;

      const match = snippets.find((s) => s.name === snippetName);
      if (!match) {
        throw new Error(`Snippet '${snippetName}' not found`);
      }

      return http
        .post(CreateConfigProfileCommand.url, {
          name: profileName,
          config: match.snippet as Record<string, unknown>,
        })
        .then((res) => CreateConfigProfileCommand.ResponseSchema.parse(res).response);
    },
  };
}
