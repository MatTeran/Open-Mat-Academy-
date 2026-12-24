import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const createClient = vi.fn((..._args: unknown[]) => ({ rpc }));
const sent: { to: string; subject: string }[] = [];
let later: Promise<void> = Promise.resolve();

vi.mock('@supabase/supabase-js', () => ({ createClient: (...args: unknown[]) => createClient(...args) }));
vi.mock('@/lib/email/send', () => ({
  sendEmail: async (message: { to: string; subject: string }) => {
    sent.push(message);
    return true;
  },
}));
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (work: () => Promise<void>) => {
    later = work();
  },
}));

import { POST } from '../app/api/delete-account/route';

const ask = (body: unknown, token?: string) =>
  POST(
    new Request('https://coach.my-gi.app/api/delete-account', {
      method: 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  rpc.mockReset();
  createClient.mockClear();
  sent.length = 0;
});

describe('deleting an account', () => {
  it('does nothing without the person’s own sign-in', async () => {
    expect((await ask({})).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('acts as that person, then emails everyone who needs to know', async () => {
    rpc.mockResolvedValue({
      data: {
        email: 'a@test.local',
        new_owners: [{ email: 'b@test.local', gym: 'Gym B' }],
        closed: [{ gym: 'Gym C', emails: ['c@test.local'] }],
      },
      error: null,
    });
    const response = await ask({ gyms: { b: 'id', c: 'close', bad: 5 } }, 'my-token');
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('delete_my_account', { p_gyms: { b: 'id', c: 'close' } });
    expect(createClient.mock.calls[0][2]).toMatchObject({ global: { headers: { Authorization: 'Bearer my-token' } } });
    await later;
    expect(sent.map((email) => email.to)).toEqual(['a@test.local', 'b@test.local', 'c@test.local']);
  });

  it('passes on messages for people, and hides the rest', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Choose what happens to Gym B first.' } });
    expect(await (await ask({}, 't')).json()).toEqual({ message: 'Choose what happens to Gym B first.' });
    rpc.mockResolvedValue({ data: null, error: { code: '23503', message: 'violates foreign key' } });
    expect((await (await ask({}, 't')).json()).message).toContain('Nothing was deleted');
    expect(sent).toHaveLength(0);
  });
});
