export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export const GROUPS_QUERY_KEY = ['groups'] as const;
export const groupDetailKey = (groupId: string) => ['groups', groupId] as const;

export const INVITES_QUERY_KEY = ['invites'] as const;
export const invitePreviewKey = (token: string) => ['invites', token] as const;
