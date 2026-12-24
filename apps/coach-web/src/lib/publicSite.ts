/** The public address. Coach Web lives at coach.my-gi.app. */
const PUBLIC_HOSTS = ['my-gi.app', 'www.my-gi.app'];

/**
 * my-gi.app only shows public pages. Until the website is built that's the
 * privacy policy, so the front page goes there and anything else goes to Coach Web.
 * Returns where to send the visitor, or null to show the page they asked for.
 */
export function publicSiteRedirect(host: string | null, path: string, search = ''): string | null {
  if (!host || !PUBLIC_HOSTS.includes(host.toLowerCase().split(':')[0])) return null;
  if (path === '/privacy' || path === '/privacy/') return null;
  if (path === '/') return 'https://my-gi.app/privacy';
  return `https://coach.my-gi.app${path}${search}`;
}
