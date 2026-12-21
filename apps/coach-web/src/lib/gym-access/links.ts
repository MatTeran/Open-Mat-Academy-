/** Links a gym shares so people can join from their phone. */

export function inviteLink(origin: string, token: string): string {
  return `${origin}/join?invite=${encodeURIComponent(token)}`;
}

export function codeLink(origin: string, code: string): string {
  return `${origin}/join?code=${encodeURIComponent(code)}`;
}

export function inviteMessage(gymName: string, link: string): string {
  return `You're invited to join ${gymName} on My Gi! Tap this link to get the app and join: ${link}`;
}

/** Opens the Messages app with the text filled in (works on phones and Macs). */
export function smsHref(gymName: string, link: string): string {
  return `sms:?&body=${encodeURIComponent(inviteMessage(gymName, link))}`;
}

export function mailtoHref(email: string | null, gymName: string, link: string): string {
  const subject = `Join ${gymName} on My Gi`;
  const body = `Hi!\n\n${inviteMessage(gymName, link)}\n\nSee you on the mat.`;
  return `mailto:${email ? encodeURIComponent(email) : ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Group a 6-character code as "K7M 2QX" so it's easy to read out loud. */
export function formatCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}
