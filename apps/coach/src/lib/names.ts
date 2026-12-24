/** "Priya Patel" → "Priya P." — the screen faces the room, so no full names. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Member';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** "209 Jiu Jitsu" → "209", "Open Mat Academy" → "OMA". Stands in for the gym's logo. */
export function gymInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (/^\d{1,4}$/.test(parts[0] ?? '')) return parts[0];
  return parts.slice(0, 3).map((part) => part[0].toUpperCase()).join('');
}
