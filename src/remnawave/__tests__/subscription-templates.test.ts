import {
  CreateSubscriptionTemplateCommand,
  GetSubscriptionTemplatesCommand,
  UpdateSubscriptionTemplateCommand,
} from '@remnawave/backend-contract';
import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '../http.js';
import { createSubscriptionTemplatesApi } from '../subscription-templates.js';

function makeHttpClient(overrides: Partial<HttpClient> = {}): HttpClient {
  return {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    ...overrides,
  };
}

function makeTemplateRaw(name: string, uuid: string): Record<string, unknown> {
  return {
    uuid,
    viewPosition: 0,
    name,
    templateType: 'XRAY_JSON',
    templateJson: null,
    encodedTemplateYaml: null,
  };
}

describe('createSubscriptionTemplatesApi', () => {
  describe('findUuidByName', () => {
    it('sends GET to the subscription templates endpoint', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: { total: 0, templates: [] } }),
      });
      const api = createSubscriptionTemplatesApi(http);

      await api.findUuidByName('NL_Balancer');

      expect(http.get).toHaveBeenCalledWith(GetSubscriptionTemplatesCommand.url);
    });

    it('returns the UUID of the template matching the given name', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: {
            total: 2,
            templates: [
              makeTemplateRaw('DE_Balancer', '550e8400-e29b-41d4-a716-446655440010'),
              makeTemplateRaw('NL_Balancer', '550e8400-e29b-41d4-a716-446655440011'),
            ],
          },
        }),
      });
      const api = createSubscriptionTemplatesApi(http);

      const result = await api.findUuidByName('NL_Balancer');

      expect(result).toBe('550e8400-e29b-41d4-a716-446655440011');
    });

    it('returns null when no template matches the name', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({
          response: {
            total: 1,
            templates: [makeTemplateRaw('DE_Balancer', '550e8400-e29b-41d4-a716-446655440010')],
          },
        }),
      });
      const api = createSubscriptionTemplatesApi(http);

      const result = await api.findUuidByName('NL_Balancer');

      expect(result).toBeNull();
    });

    it('returns null when there are no templates', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockResolvedValue({ response: { total: 0, templates: [] } }),
      });
      const api = createSubscriptionTemplatesApi(http);

      expect(await api.findUuidByName('NL_Balancer')).toBeNull();
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        get: vi.fn().mockRejectedValue(new Error('Unauthorized')),
      });
      const api = createSubscriptionTemplatesApi(http);

      await expect(api.findUuidByName('NL_Balancer')).rejects.toThrow('Unauthorized');
    });
  });

  describe('create', () => {
    it('sends POST to the subscription templates endpoint with name and templateType', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({
          response: makeTemplateRaw('NL_Balancer', '550e8400-e29b-41d4-a716-446655440020'),
        }),
      });
      const api = createSubscriptionTemplatesApi(http);

      await api.create('NL_Balancer', 'XRAY_JSON');

      expect(http.post).toHaveBeenCalledWith(CreateSubscriptionTemplateCommand.url, {
        name: 'NL_Balancer',
        templateType: 'XRAY_JSON',
      });
    });

    it('returns the UUID of the created template', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockResolvedValue({
          response: makeTemplateRaw('NL_Balancer', '550e8400-e29b-41d4-a716-446655440020'),
        }),
      });
      const api = createSubscriptionTemplatesApi(http);

      const result = await api.create('NL_Balancer', 'XRAY_JSON');

      expect(result).toBe('550e8400-e29b-41d4-a716-446655440020');
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        post: vi.fn().mockRejectedValue(new Error('Conflict')),
      });
      const api = createSubscriptionTemplatesApi(http);

      await expect(api.create('NL_Balancer', 'XRAY_JSON')).rejects.toThrow('Conflict');
    });
  });

  describe('updateJson', () => {
    const TEMPLATE_UUID = '550e8400-e29b-41d4-a716-446655440020';
    const templateJson = { foo: 'bar' };

    it('sends PATCH to the subscription templates endpoint with uuid and templateJson', async () => {
      const http = makeHttpClient({
        patch: vi.fn().mockResolvedValue({
          response: makeTemplateRaw('NL_Balancer', TEMPLATE_UUID),
        }),
      });
      const api = createSubscriptionTemplatesApi(http);

      await api.updateJson(TEMPLATE_UUID, templateJson);

      expect(http.patch).toHaveBeenCalledWith(UpdateSubscriptionTemplateCommand.url, {
        uuid: TEMPLATE_UUID,
        templateJson,
      });
    });

    it('propagates http errors', async () => {
      const http = makeHttpClient({
        patch: vi.fn().mockRejectedValue(new Error('Not found')),
      });
      const api = createSubscriptionTemplatesApi(http);

      await expect(api.updateJson(TEMPLATE_UUID, templateJson)).rejects.toThrow('Not found');
    });
  });
});
