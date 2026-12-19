import type { LoginInput, SignupInput, UserDto } from '@shop/shared';
import { request } from './http';

export const signup = (input: SignupInput) =>
  request<{ message: string }>('POST', '/api/auth/signup', input, { authRedirect: false });

/** A wrong password is a 401 INVALID_CREDENTIALS and must never redirect. */
export const login = (input: LoginInput) =>
  request<{ user: UserDto }>('POST', '/api/auth/login', input, { authRedirect: false });

export const logout = () => request<void>('POST', '/api/auth/logout', {}, { authRedirect: false });

/** Initial session probe: a 401 here means "not logged in", not "expired". */
export const me = () => request<{ user: UserDto }>('GET', '/api/auth/me', undefined, { authRedirect: false });
