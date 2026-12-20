/** URL-safe slug from a display name. */
export function slugify(value: string, fallback: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  // Names in other scripts (e.g. 柔術) have no Latin letters: never return an empty slug.
  return slug || fallback;
}
