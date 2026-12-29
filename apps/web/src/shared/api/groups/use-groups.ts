'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '~/shared/api/client';
import {
  groupDetailKey,
  GROUPS_QUERY_KEY,
  invitePreviewKey,
  INVITES_QUERY_KEY,
} from '~/shared/api/query-keys';

import type {
  CreateExpensePayload,
  CreateGroupPayload,
  CreateSettlementPayload,
  GroupDetailDto,
  GroupListItemDto,
  InvitePreviewDto,
} from './groups.model';

export { groupDetailKey, GROUPS_QUERY_KEY, invitePreviewKey, INVITES_QUERY_KEY };

export function useGroups(enabled = true) {
  return useQuery({
    queryKey: GROUPS_QUERY_KEY,
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ groups: GroupListItemDto[] }>('/groups', { signal });
      return res.groups;
    },
    enabled,
  });
}

export function useGroupDetail(groupId: string, enabled = true) {
  return useQuery({
    queryKey: groupDetailKey(groupId),
    queryFn: ({ signal }) =>
      apiFetch<GroupDetailDto>(`/groups/${encodeURIComponent(groupId)}`, { signal }),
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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
    },
  });
}

export function useUpdateGroup(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGroupPayload) =>
      apiFetch<{ group: { id: string; name: string; description: string | null } }>(
        `/groups/${encodeURIComponent(groupId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
      void queryClient.invalidateQueries({ queryKey: INVITES_QUERY_KEY });
    },
  });
}

export function useRotateInvite(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      apiFetch<{ inviteToken: string }>(`/groups/${encodeURIComponent(groupId)}/invite/rotate`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: INVITES_QUERY_KEY });
    },
  });
}

export function useAddExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateExpensePayload) =>
      apiFetch<{ id: string }>(`/groups/${encodeURIComponent(groupId)}/expenses`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
    },
  });
}

export function useUpdateExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ expenseId, payload }: { expenseId: string; payload: CreateExpensePayload }) =>
      apiFetch<{ id: string }>(
        `/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
    },
  });
}

export function useDeleteExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (expenseId: string) =>
      apiFetch<void>(
        `/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}`,
        {
          method: 'DELETE',
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
    },
  });
}

export function useAddSettlement(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateSettlementPayload) =>
      apiFetch<{ id: string }>(`/groups/${encodeURIComponent(groupId)}/settlements`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
    },
  });
}

export function useDeleteSettlement(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (settlementId: string) =>
      apiFetch<void>(
        `/groups/${encodeURIComponent(groupId)}/settlements/${encodeURIComponent(settlementId)}`,
        {
          method: 'DELETE',
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
    },
  });
}

export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: invitePreviewKey(token),
    queryFn: ({ signal }) =>
      apiFetch<InvitePreviewDto>(`/invites/${encodeURIComponent(token)}`, { signal }),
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
    onSuccess: (data, token) => {
      queryClient.removeQueries({ queryKey: groupDetailKey(data.groupId) });
      void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
      void queryClient.invalidateQueries({ queryKey: invitePreviewKey(token) });
    },
  });
}
