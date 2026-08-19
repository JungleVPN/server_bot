import { GetPubKeyCommand } from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type KeygenApi = {
  getPubKey(): Promise<string>;
};

export function createKeygenApi(http: HttpClient): KeygenApi {
  return {
    getPubKey: async () => {
      const data = await http.get(GetPubKeyCommand.url);
      return GetPubKeyCommand.ResponseSchema.parse(data).response.pubKey;
    },
  };
}
