import { CreateUserCommand, GetUserByUsernameCommand } from '@remnawave/backend-contract';
import { RemnawaveApiError } from './errors.js';
import type { HttpClient } from './http.js';

export type UsersApi = {
  ensureServiceUser(
    request: CreateUserCommand.RequestBody,
  ): Promise<CreateUserCommand.Response['response']>;
};

export function createUsersApi(http: HttpClient): UsersApi {
  return {
    ensureServiceUser: async (request) => {
      try {
        const data = await http.get(GetUserByUsernameCommand.url(request.username));
        return GetUserByUsernameCommand.ResponseSchema.parse(data).response;
      } catch (err) {
        if (!(err instanceof RemnawaveApiError) || err.status !== 404) throw err;
      }

      const data = await http.post(CreateUserCommand.url, request);
      return CreateUserCommand.ResponseSchema.parse(data).response;
    },
  };
}
