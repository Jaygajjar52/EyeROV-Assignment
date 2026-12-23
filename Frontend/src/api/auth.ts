import { apiRequest } from './client';
import type { LoginInput, LoginResponse } from './types';

export function login(input: LoginInput, signal?: AbortSignal): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: input,
    auth: false,
    signal,
  });
}
