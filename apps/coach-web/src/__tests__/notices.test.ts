import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const sent: { to: string; subject: string; html: string; text: string; reply_to?: string }[] = [];
let mailWorks = true;
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ rpc }) }));
vi.mock('@/lib/email/send', () => ({
  sendEmail: async (message: (typeof sent)[number]) => {
    sent.push(message);
    return mailWorks;
  },
}));

import { POST } from '../app/api/notices/route';

const key = 'a'.repeat(64);
const ring = (body: unknown = { key }) =>
  POST(new Request('https://coach.my-gi.app/api/notices', { method: 'POST', body: JSON.stringify(body) }));
const notice = {
  kind: 'waiting',
  name: 'Sam <b>Lee</b>',
  teen: false,
  email: null,
  finished: true,
  gym: '209 Jiu Jitsu',
  to: ['owner@example.com', 'coach@sample.209jiujitsu.invalid'],
};

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: notice, error: null });
  sent.length = 0;
  mailWorks = true;
});

describe('notice emails', () => {
  it('tells the owner someone is waiting, and skips made-up addresses', async () => {
    expect((await ring()).status).toBe(204);
    expect(sent.map((mail) => mail.to)).toEqual(['owner@example.com']);
    expect(sent[0].html).toContain('Sam &lt;b&gt;Lee');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('sends a stuck sign-up only to us, with a way to write back', async () => {
    rpc.mockResolvedValue({ data: { ...notice, kind: 'stuck', email: 'sam@example.com', gym: null, to: [], finished: false }, error: null });
    await ring();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'mat.teran6@gmail.com', reply_to: 'sam@example.com' });
    expect(sent[0].text).toContain('typo');
  });

  it('tries again later when the email fails', async () => {
    mailWorks = false;
    await ring();
    expect(rpc).toHaveBeenLastCalledWith('release_notice', { p_key: key });
  });

  it('gives strangers nothing', async () => {
    expect((await ring({ key: 'guess' })).status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: null });
    expect((await ring()).status).toBe(204);
    expect(sent).toHaveLength(0);
  });
});
