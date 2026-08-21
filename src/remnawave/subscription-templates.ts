import {
  CreateSubscriptionTemplateCommand,
  GetSubscriptionTemplatesCommand,
  UpdateSubscriptionTemplateCommand,
} from '@remnawave/backend-contract';
import type { HttpClient } from './http.js';

export type SubscriptionTemplatesApi = {
  findUuidByName(name: string): Promise<string | null>;
  create(name: string, templateType: string): Promise<string>;
  updateJson(uuid: string, templateJson: Record<string, unknown>): Promise<void>;
};

export function createSubscriptionTemplatesApi(http: HttpClient): SubscriptionTemplatesApi {
  return {
    findUuidByName: async (name) => {
      const data = await http.get(GetSubscriptionTemplatesCommand.url);
      const { templates } = GetSubscriptionTemplatesCommand.ResponseSchema.parse(data).response;
      return templates.find((t) => t.name === name)?.uuid ?? null;
    },

    create: async (name, templateType) => {
      const data = await http.post(CreateSubscriptionTemplateCommand.url, { name, templateType });
      return CreateSubscriptionTemplateCommand.ResponseSchema.parse(data).response.uuid;
    },

    updateJson: async (uuid, templateJson) => {
      await http.patch(UpdateSubscriptionTemplateCommand.url, { uuid, templateJson });
    },
  };
}
