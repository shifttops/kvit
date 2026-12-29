export function sanitizeNextUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '/groups';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/groups';
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 127) {
      return '/groups';
    }
  }
  try {
    const parsed = new URL(trimmed, 'https://kvit.local');
    if (parsed.origin !== 'https://kvit.local') {
      return '/groups';
    }
    if (
      parsed.pathname === '/groups' ||
      parsed.pathname.startsWith('/groups/') ||
      parsed.pathname.startsWith('/invite/')
    ) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return '/groups';
  } catch {
    return '/groups';
  }
}
