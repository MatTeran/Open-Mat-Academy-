import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const sent: { to: string; reply_to?: string; subject: string; html: string }[] = [];
let mailWorks = true;
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({ rpc }) }));
vi.mock('@/lib/email/send', () => ({
  sendEmail: async (message: (typeof sent)[number]) => {
    sent.push(message);
    return mailWorks;
  },
}));

import { OPTIONS, POST } from '../app/api/early-access/route';

const SITE = 'https://my-gi.app';
const person = { name: ' Alex  Chen ', email: 'Alex@Example.com', gym: 'Sample Gym, Tracy', role: 'parent', gymOnMyGi: 'no', hasIphone: true };
const ask = (body: unknown, origin = SITE) =>
  POST(
    new Request('https://coach.my-gi.app/api/early-access', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ error: null });
  sent.length = 0;
  mailWorks = true;
});

describe('early access sign-up', () => {
  it('saves the person, then emails us so we can reply to them', async () => {
    const response = await ask(person);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('join_early_access', {
      p_name: 'Alex Chen',
      p_email: 'alex@example.com',
      p_gym: 'Sample Gym, Tracy',
      p_role: 'parent',
      p_gym_on_my_gi: 'no',
      p_has_iphone: true,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'valley.mat1@gmail.com', reply_to: 'alex@example.com' });
    expect(sent[0].html).toContain('Not yet');
  });

  it('still counts as saved when our notice fails', async () => {
    mailWorks = false;
    expect((await ask(person)).status).toBe(200);
  });

  it('never says someone is on the list when they were not saved', async () => {
    rpc.mockResolvedValue({ error: { code: 'XX000', message: 'secret detail' } });
    const response = await ask(person);
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain('secret detail');
    expect(sent).toHaveLength(0);
  });

  it('passes on messages written for people', async () => {
    rpc.mockResolvedValue({ error: { code: 'P0001', message: 'That email doesn’t look right.' } });
    const response = await ask(person);
    expect(response.status).toBe(400);
    expect((await response.json()).message).toContain('doesn’t look right');
  });

  it('ignores bots and broken requests', async () => {
    expect((await ask({ ...person, website: 'spam' })).status).toBe(200);
    expect((await ask('not json')).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it('escapes what people type in the email', async () => {
    await ask({ ...person, name: '<img src=x>' });
    expect(sent[0].html).not.toContain('<img src=x>');
  });

  it('only lets our own websites use it from a browser', async () => {
    const allowed = (origin: string) =>
      OPTIONS(new Request('https://coach.my-gi.app/api/early-access', { method: 'OPTIONS', headers: { origin } })).headers.get(
        'access-control-allow-origin',
      );
    expect(allowed(SITE)).toBe(SITE);
    expect(allowed('https://example.com')).toBeNull();
    expect((await ask(person)).headers.get('access-control-allow-origin')).toBe(SITE);
  });
});
