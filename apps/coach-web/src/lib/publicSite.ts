/** The public address. Coach Web lives at coach.my-gi.app. */
const PUBLIC_HOSTS = ['my-gi.app', 'www.my-gi.app'];

/** The website's own files. next.config.js serves them from apps/website. */
const WEBSITE = /^\/(?:styles\.css|site\.js|img\/.*)?$/;

export function isPublicSite(host: string | null): boolean {
  return !!host && PUBLIC_HOSTS.includes(host.toLowerCase().split(':')[0]);
}

/**
 * my-gi.app only shows public pages: the website and the privacy policy.
 * Anything else goes to Coach Web.
 * Returns where to send the visitor, or null to show the page they asked for.
 */
export function publicSiteRedirect(host: string | null, path: string, search = ''): string | null {
  if (!isPublicSite(host)) return null;
  if (path === '/privacy' || path === '/privacy/' || WEBSITE.test(path)) return null;
  return `https://coach.my-gi.app${path}${search}`;
}
