import {
  GetInternalSquadByUuidCommand,
  UpdateInternalSquadCommand,
} from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type InternalSquadsApi = {
  getInboundUuids(squadUuid: string): Promise<string[]>;
  updateInbounds(squadUuid: string, inboundUuids: string[]): Promise<void>;
};

export function createInternalSquadsApi(http: HttpClient): InternalSquadsApi {
  return {
    getInboundUuids: async (squadUuid) => {
      const data = await http.get(GetInternalSquadByUuidCommand.url(squadUuid));
      const { inbounds } = GetInternalSquadByUuidCommand.ResponseSchema.parse(data).response;
      return inbounds.map((inbound) => inbound.uuid);
    },

    updateInbounds: async (squadUuid, inboundUuids) => {
      await http.patch(UpdateInternalSquadCommand.url, {
        uuid: squadUuid,
        inbounds: inboundUuids,
      });
    },
  };
}
