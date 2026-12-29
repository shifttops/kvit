let logoutIntended = false;

export function markLogoutIntent(): void {
  logoutIntended = true;
}

export function consumeLogoutIntent(): boolean {
  const wasIntended = logoutIntended;
  logoutIntended = false;
  return wasIntended;
}

export function clearLogoutIntent(): void {
  logoutIntended = false;
}
