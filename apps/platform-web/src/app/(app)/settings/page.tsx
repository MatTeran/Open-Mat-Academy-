import { Notice, buttonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { SignOutButton } from '@/components/auth/AuthActions';
import { PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { changeMyPasswordAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';

const LINKS = [
  { label: 'Coach Web (for gym owners and coaches)', url: 'https://my-gi-coach.vercel.app' },
  { label: 'Command Center (this site)', url: 'https://my-gi-command-center.vercel.app' },
  { label: 'Supabase dashboard', url: 'https://supabase.com/dashboard/project/saaeseerywmcpmnjjgap' },
  { label: 'Vercel dashboard', url: 'https://vercel.com/my-gi' },
  { label: 'GitHub repository', url: 'https://github.com/MatTeran/Open-Mat-Academy-' },
];

export default async function SettingsPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Account" title="Settings" description="Your account and the places My Gi runs." />
      <Notice ok={params.ok} error={params.error} />
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Your account" action={<SignOutButton />}>
          <p className="text-ink">{session.user.fullName}</p>
          <p className="text-sm text-mute">{session.user.email}</p>
          <div className="mt-3"><StatusBadge status={session.platformRole} /></div>
          <form action={changeMyPasswordAction} className="mt-6 space-y-3 border-t border-line pt-4">
            <p className="text-sm font-semibold text-ink">Change password</p>
            <input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="New password (8+ characters)" className={`${inputClass} w-full`} />
            <input name="confirm" type="password" minLength={8} required autoComplete="new-password" placeholder="Type it again" className={`${inputClass} w-full`} />
            <button className={buttonClass}>Change password</button>
          </form>
        </SectionCard>
        <SectionCard title="Where everything lives">
          <ul className="space-y-3 text-sm">
            {LINKS.map((l) => (
              <li key={l.url}>
                <a href={l.url} target="_blank" rel="noreferrer" className="text-ink underline-offset-4 hover:underline">{l.label}</a>
                <p className="text-xs text-mute">{l.url}</p>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
