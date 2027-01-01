import { SIGNUP_INBOX } from '@/lib/email/earlyAccess';
import { noticeEmail, type Notice } from '@/lib/email/notices';
import { sendEmail } from '@/lib/email/send';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Sample gyms have made-up addresses that can't get mail. */
const REAL = /^[^@\s]+@[^@\s]+\.(?!invalid$|local$|test$|example$)[^@\s.]+$/i;

/**
 * The database calls this with a one-time key when someone joins, waits or gets
 * stuck. The answer is always the same, so it says nothing about the key.
 */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  let key = '';
  try {
    key = String(((await request.json()) as { key?: unknown })?.key ?? '');
  } catch {
    return done;
  }
  if (!/^[0-9a-f]{64}$/.test(key)) return done;

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc('claim_notice', { p_key: key });
    if (error) console.error('[notices] could not read a notice:', error.code);
    const notice = data as Notice | null;
    if (!notice) return done;

    const to = notice.kind === 'stuck' ? [SIGNUP_INBOX] : notice.to.filter((address) => REAL.test(address)).slice(0, 5);
    const email = noticeEmail(notice);
    const sent = await Promise.all(
      to.map((address) => sendEmail({ to: address, ...email, ...(notice.email ? { reply_to: notice.email } : {}) })),
    );
    // Only when nobody got it, so a retry never repeats an email.
    if (to.length > 0 && !sent.includes(true)) await supabase.rpc('release_notice', { p_key: key });
  } catch {
    console.error('[notices] a notice could not be sent');
  }
  return done;
}
