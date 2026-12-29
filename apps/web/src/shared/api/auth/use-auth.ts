'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '~/shared/api/client';
import { AUTH_QUERY_KEY, GROUPS_QUERY_KEY, INVITES_QUERY_KEY } from '~/shared/api/query-keys';

import type { AuthResponse, LoginPayload, RegisterPayload } from './auth.model';
import { clearLogoutIntent } from './logout-intent';

export { AUTH_QUERY_KEY };

export function useMe() {
  return useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async ({ signal }) => {
      try {
        const res = await apiFetch<AuthResponse>('/auth/me', { signal });
        return res.user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: LoginPayload) =>
      apiFetch<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async (data) => {
      clearLogoutIntent();
      await Promise.all([
        queryClient.cancelQueries({ queryKey: GROUPS_QUERY_KEY }),
        queryClient.cancelQueries({ queryKey: INVITES_QUERY_KEY }),
      ]);
      queryClient.removeQueries({ queryKey: GROUPS_QUERY_KEY });
      queryClient.removeQueries({ queryKey: INVITES_QUERY_KEY });
      queryClient.setQueryData(AUTH_QUERY_KEY, data.user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: RegisterPayload) =>
      apiFetch<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async (data) => {
      clearLogoutIntent();
      await Promise.all([
        queryClient.cancelQueries({ queryKey: GROUPS_QUERY_KEY }),
        queryClient.cancelQueries({ queryKey: INVITES_QUERY_KEY }),
      ]);
      queryClient.removeQueries({ queryKey: GROUPS_QUERY_KEY });
      queryClient.removeQueries({ queryKey: INVITES_QUERY_KEY });
      queryClient.setQueryData(AUTH_QUERY_KEY, data.user);
    },
  });
}

export function useDemoLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (persona: 'sasha' | 'petya' | 'dima' = 'sasha') =>
      apiFetch<AuthResponse>('/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ persona }),
      }),
    onSuccess: async (data) => {
      clearLogoutIntent();
      await Promise.all([
        queryClient.cancelQueries({ queryKey: GROUPS_QUERY_KEY }),
        queryClient.cancelQueries({ queryKey: INVITES_QUERY_KEY }),
      ]);
      queryClient.removeQueries({ queryKey: GROUPS_QUERY_KEY });
      queryClient.removeQueries({ queryKey: INVITES_QUERY_KEY });
      queryClient.setQueryData(AUTH_QUERY_KEY, data.user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      apiFetch<void>('/auth/logout', {
        method: 'POST',
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: GROUPS_QUERY_KEY }),
        queryClient.cancelQueries({ queryKey: INVITES_QUERY_KEY }),
      ]);
      queryClient.removeQueries({ queryKey: GROUPS_QUERY_KEY });
      queryClient.removeQueries({ queryKey: INVITES_QUERY_KEY });
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
    },
  });
}
