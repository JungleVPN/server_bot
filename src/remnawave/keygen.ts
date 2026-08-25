import { GetNodeSecretKeyCommand } from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type KeygenApi = {
  getPubKey(): Promise<string>;
};

export function createKeygenApi(http: HttpClient): KeygenApi {
  return {
    getPubKey: async () => {
      const data = await http.get(GetNodeSecretKeyCommand.url);
      return GetNodeSecretKeyCommand.ResponseSchema.parse(data).response.secretKey;
    },
  };
}
