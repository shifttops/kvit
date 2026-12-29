'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { groupDetailKey, GROUPS_QUERY_KEY } from '~/shared/api/query-keys';

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting';

const INVALIDATE_DEBOUNCE_MS = 80;

export function useGroupEvents(groupId: string, enabled = true): RealtimeStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');

  useEffect(() => {
    if (!enabled || !groupId || typeof EventSource === 'undefined') {
      setStatus('connecting');
      return;
    }

    setStatus('connecting');

    const source = new EventSource(`/api/v1/groups/${encodeURIComponent(groupId)}/events`, {
      withCredentials: true,
    });
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    let needsCatchUp = false;

    const scheduleInvalidate = () => {
      if (closed) return;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (closed) return;
        void queryClient.invalidateQueries({ queryKey: groupDetailKey(groupId) });
        void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
      }, INVALIDATE_DEBOUNCE_MS);
    };

    const handleConnected = () => {
      if (closed) return;
      setStatus('connected');
      if (needsCatchUp) {
        needsCatchUp = false;
        scheduleInvalidate();
      }
    };

    const handleGroupUpdated = () => {
      scheduleInvalidate();
    };

    const handleError = () => {
      if (closed) return;
      needsCatchUp = true;
      setStatus('reconnecting');
    };

    source.addEventListener('connected', handleConnected);
    source.addEventListener('group_updated', handleGroupUpdated);
    source.addEventListener('error', handleError);

    return () => {
      closed = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      source.removeEventListener('connected', handleConnected);
      source.removeEventListener('group_updated', handleGroupUpdated);
      source.removeEventListener('error', handleError);
      source.close();
    };
  }, [groupId, enabled, queryClient]);

  return status;
}

export function useUserGroupsEvents(enabled = true): RealtimeStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') {
      setStatus('connecting');
      return;
    }

    setStatus('connecting');

    const source = new EventSource('/api/v1/groups/events', {
      withCredentials: true,
    });
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    let needsCatchUp = false;

    const scheduleInvalidate = () => {
      if (closed) return;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (closed) return;
        void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY, exact: true });
      }, INVALIDATE_DEBOUNCE_MS);
    };

    const handleConnected = () => {
      if (closed) return;
      setStatus('connected');
      if (needsCatchUp) {
        needsCatchUp = false;
        scheduleInvalidate();
      }
    };

    const handleGroupsUpdated = () => {
      scheduleInvalidate();
    };

    const handleError = () => {
      if (closed) return;
      needsCatchUp = true;
      setStatus('reconnecting');
    };

    source.addEventListener('connected', handleConnected);
    source.addEventListener('groups_updated', handleGroupsUpdated);
    source.addEventListener('error', handleError);

    return () => {
      closed = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      source.removeEventListener('connected', handleConnected);
      source.removeEventListener('groups_updated', handleGroupsUpdated);
      source.removeEventListener('error', handleError);
      source.close();
    };
  }, [enabled, queryClient]);

  return status;
}
