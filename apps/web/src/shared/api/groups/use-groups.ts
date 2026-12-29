'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '~/shared/api/client';

import type {
  CreateExpensePayload,
  CreateGroupPayload,
  CreateSettlementPayload,
  GroupDetailDto,
  GroupListItemDto,
  InvitePreviewDto,
} from './groups.model';

export const GROUPS_QUERY_KEY = ['groups'] as const;
export const groupDetailKey = (groupId: string) => ['groups', groupId] as const;

export function useGroups(enabled = true) {
  return useQuery({
    queryKey: GROUPS_QUERY_KEY,
    queryFn: async () => {
      const res = await apiFetch<{ groups: GroupListItemDto[] }>('/groups');
      return res.groups;
    },
    enabled,
  });
}

export function useGroupDetail(groupId: string, enabled = true) {
  return useQuery({
    queryKey: groupDetailKey(groupId),
    queryFn: () => apiFetch<GroupDetailDto>(`/groups/${groupId}`),
    enabled: Boolean(groupId) && enabled,
  });
}

export function useCreateGroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGroupPayload) =>
      apiFetch<{ group: GroupListItemDto }>('/groups', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, token) => {
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
      void queryClient.invalidateQueries({ queryKey: ['invites', token] });
    },
  });
}

export function useUpdateGroup(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGroupPayload) =>
      apiFetch<{ group: { id: string; name: string; description: string | null } }>(
        `/groups/${groupId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
}

export function useRotateInvite(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      apiFetch<{ inviteToken: string }>(`/groups/${groupId}/invite/rotate`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: ['invites'] });
    },
  });
}

export function useAddExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateExpensePayload) =>
      apiFetch<{ id: string }>(`/groups/${groupId}/expenses`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
}

export function useUpdateExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ expenseId, payload }: { expenseId: string; payload: CreateExpensePayload }) =>
      apiFetch<{ id: string }>(`/groups/${groupId}/expenses/${expenseId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
}

export function useDeleteExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (expenseId: string) =>
      apiFetch<void>(`/groups/${groupId}/expenses/${expenseId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
}

export function useAddSettlement(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateSettlementPayload) =>
      apiFetch<{ id: string }>(`/groups/${groupId}/settlements`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
}

export function useDeleteSettlement(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (settlementId: string) =>
      apiFetch<void>(`/groups/${groupId}/settlements/${settlementId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
}

export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: ['invites', token],
    queryFn: () => apiFetch<InvitePreviewDto>(`/invites/${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useJoinInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (token: string) =>
      apiFetch<{ groupId: string; joined: boolean }>(`/invites/${encodeURIComponent(token)}/join`, {
        method: 'POST',
      }),
    onSuccess: (_data, token) => {
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
      void queryClient.invalidateQueries({ queryKey: ['invites', token] });
    },
  });
}
