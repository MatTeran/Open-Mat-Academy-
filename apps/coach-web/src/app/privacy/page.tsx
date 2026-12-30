import type { Metadata } from 'next';
import Image from 'next/image';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Privacy policy · My Gi',
  description: 'How My Gi handles information about gyms, coaches, students and families.',
};

const CONTACT = 'valley.mat1@gmail.com';

const COLLECTED: [what: string, examples: string, from: string][] = [
  ['Account details', 'Name, email address, and a password if you choose one (stored encrypted by our sign-in provider)', 'You, when you sign up'],
  ['Gym membership', 'Which gym you joined, your role (member, coach, owner), join date, approval status', 'You and your gym'],
  [
    'Training information',
    'Belt rank and stripes, whether you train or only bring your kids, classes reserved and attended, check-ins, your front-desk check-in PIN, training log entries, achievements, coach notes and promotions',
    'You, your coaches and the app as you use it',
  ],
  [
    'Age group',
    'Adult or teen. We ask for a birth month and year when you sign up, work out the answer on your phone, and never keep or send the date.',
    'You, when you sign up',
  ],
  ['Parent’s email', 'For ages 13 to 17, the email of the parent or guardian who gives permission, and when they said yes', 'The teen or their parent'],
  ['Family members', 'Name, relationship, belt, stripes, program and check-in PIN of people you add to your account, including children', 'You, as the account holder'],
  ['Profile photo', 'A photo you choose to upload', 'You'],
  [
    'Payment information',
    'Subscription and dues status, amounts and dates. Card numbers are handled by our payment processor (Stripe or your gym’s payment provider); we never see or store full card numbers.',
    'You, your gym and payment providers',
  ],
  ['Device and usage information', 'App version, device type, crash reports, notification settings, and basic logs of how the Service is used', 'Your device'],
  ['Early access list', 'If you ask to try My Gi on our website: your name, email, gym, whether you’re a student or parent, and whether you have an iPhone or iPad. Email us to be taken off the list.', 'You'],
  ['Messages to us', 'Support emails and feedback', 'You'],
];

function Mail() {
  return (
    <a href={`mailto:${CONTACT}`} className="font-semibold text-white underline underline-offset-4">
      {CONTACT}
    </a>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-3 pl-6">{children}</ul>;
}

const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-white">{children}</strong>;

/** Draft pending legal review. Source: "My Gi Privacy Policy (draft)". */
export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-ink px-5 py-10 sm:py-16">
      <main className="mx-auto max-w-3xl space-y-12 text-lg leading-8 text-[#C9C9C9]">
        <header className="space-y-5">
          <Image src="/sign-logo.png" alt="My Gi" width={72} height={72} className="rounded-2xl" priority />
          <h1 className="font-display text-4xl leading-tight tracking-tight text-white sm:text-5xl">Privacy policy</h1>
          <p>Last updated December 29, 2026</p>
          <p className="rounded-2xl border border-line bg-surface px-5 py-4">
            <B>Draft, pending legal review.</B> This describes how My Gi handles information today. The wording may change
            after review.
          </p>
        </header>

        <Section title="Who we are and what this policy covers">
          <p>
            My Gi is operated by Mat Teran in California (“My Gi,” “we,” “us”). This policy explains how we handle
            information when you use the My Gi app, the My Gi Coach app, Coach Web, the My Gi Command Center and our
            websites (together, the “Service”). The Service is offered in the United States.
          </p>
          <p>
            My Gi is software that martial arts academies (“gyms”) use to run classes and stay in touch with their
            members. When you join a gym on My Gi, that gym can see the information described below. Each gym is
            responsible for how it uses its members’ information in its own business, and we process that information on
            the gym’s behalf.
          </p>
        </Section>

        <Section title="Information we collect">
          <dl className="divide-y divide-line border-y border-line">
            {COLLECTED.map(([what, examples, from]) => (
              <div key={what} className="py-5">
                <dt className="font-semibold text-white">{what}</dt>
                <dd>{examples}</dd>
                <dd className="text-base">Comes from: {from}</dd>
              </div>
            ))}
          </dl>
          <p>
            <B>Location.</B> If you allow it, the My Gi app uses your phone’s location while the app is open to find
            Jiu Jitsu events near you. The distance is worked out on your phone. We do not store your location or share
            it with your gym. If you tap a link to search for events on another website, that search includes the name of
            your city. You can turn location off in your device settings.
          </p>
          <p>We do not collect contacts, health records, or government ID numbers.</p>
        </Section>

        <Section title="How we use information">
          <p>We use information only to run and improve the Service:</p>
          <List>
            <li>Provide the apps: sign-in, class schedules, reservations, check-in, training history, belt progress and family accounts.</li>
            <li>Let your gym manage its members, classes, attendance and promotions.</li>
            <li>Send messages you expect: sign-in links, invites, class reminders and gym announcements. You can turn off push notifications in your device settings.</li>
            <li>Process payments and subscriptions through our payment providers.</li>
            <li>Keep the Service secure, prevent fraud and abuse, and fix problems.</li>
            <li>Understand how features are used so we can improve them, using aggregated information where possible.</li>
            <li>Meet legal obligations.</li>
          </List>
          <p>We do not sell personal information, and we do not use it for targeted advertising.</p>
        </Section>

        <Section title="How information is shared">
          <List>
            <li>
              <B>Your gym.</B> Owners, managers and coaches at the gym you join can see your account details, training
              information and family members linked to your account. Coach notes are visible only to coaches, never to
              members. Gyms cannot see information from other gyms you belong to.
            </li>
            <li>
              <B>Students at your gym.</B> Active members of your gym can find your name, photo and belt when they look for
              a training partner. You can turn this off in Settings.
            </li>
            <li>
              <B>The front-desk screen.</B> If your gym uses check-in on an iPad or TV, people at the front desk may see
              your first name and last initial.
            </li>
            <li>
              <B>Service providers</B> who run parts of the Service for us and only for that purpose: hosting and
              database (Supabase, Vercel), app builds and delivery (Expo, Apple, Google), email delivery (Resend) and
              payments (Stripe, and your gym’s payment provider if it connects one, such as Square, PushPress, Mindbody
              or Zen Planner).
            </li>
            <li>
              <B>Legal reasons,</B> when required by law or to protect the safety and rights of people, our users or My Gi.
            </li>
            <li>
              <B>Business changes.</B> If My Gi is sold or merged, information may transfer to the new owner under this
              policy.
            </li>
          </List>
          <p>We do not share personal information with advertisers or data brokers.</p>
        </Section>

        <Section title="Children’s information and family accounts">
          <p>
            Children under 13 cannot create their own My Gi account. A parent or legal guardian may add a child to their
            own account as a family member, so the gym can track the child’s classes, reservations and belt progress.
          </p>
          <List>
            <li>
              <B>Parental consent.</B> By adding a child, the parent or guardian confirms they have authority to do so
              and consents to us collecting the child’s information described in this policy, only to provide the
              Service to that family and their gym.
            </li>
            <li>
              <B>What we collect about a child:</B> name, relationship to the parent, belt and stripes, program, check-in
              PIN, and the classes reserved and attended. We do not collect a child’s email, phone number, photo or
              location, and children cannot message other users.
            </li>
            <li>
              <B>Who can see it:</B> the parent or guardian and the coaches at the child’s gym. The front-desk screen may
              show the child’s first name and last initial.
            </li>
            <li>
              <B>Parent controls.</B> A parent can review, change or delete a child’s information at any time in the app
              (Profile, then Linked Family), or by emailing <Mail />. Unlinking a child removes them from the parent’s
              account and cancels their reservations.
            </li>
            <li>
              <B>Teens 13–17</B> may have their own account once a parent or guardian says yes from a link we email them. The link stops
              working after 7 days, and we regularly clear out the email addresses of parents who never answered. A parent can take back their permission or have the account
              deleted by emailing <Mail />.
            </li>
          </List>
          <p>If we learn we collected information from a child under 13 without a parent’s consent, we will delete it.</p>
        </Section>

        <Section title="Your choices and rights">
          <p>You can, at any time:</p>
          <List>
            <li>
              <B>See and correct</B> your profile and family information in the app.
            </li>
            <li>
              <B>Download a copy</B> of your information by emailing <Mail />. We respond within 30 days.
            </li>
            <li>
              <B>Delete your account</B> in the app: Settings in My Gi, or More in My Gi Coach. It happens right away. You
              can also email <Mail />. Deleting your account removes you from every gym on My Gi.
            </li>
            <li>
              <B>Leave a gym</B> by asking the gym or emailing us.
            </li>
            <li>
              <B>Turn off notifications</B> in your device settings.
            </li>
          </List>
          <p>
            <B>California residents</B> have the right to know what personal information we collect and how it is used, to
            request deletion or correction, and not to be discriminated against for using these rights. We do not sell or
            share personal information for cross-context behavioral advertising. To use these rights, email <Mail />; we
            may need to confirm your identity first. An authorized agent may make a request for you.
          </p>
          <p>
            If your request is about information a gym controls (for example, its attendance records), we may pass your
            request to that gym.
          </p>
        </Section>

        <Section title="Retention, security and deletion">
          <List>
            <li>
              <B>How long we keep it.</B> We keep your information while your account is active. After you delete your
              account, we delete it or remove your name from it right away, except records we must keep by law (such as
              payment records, usually up to 7 years) and backups, which roll off within 30 days.
            </li>
            <li>
              <B>When a gym leaves My Gi,</B> we delete its records 90 days after it closes its account, unless
              the gym asks us to delete it sooner or to export it.
            </li>
            <li>
              <B>Security.</B> Data is encrypted in transit and at rest. Each gym’s information is kept separate by
              database access rules, staff access is limited and logged, and sign-in uses email links or encrypted
              passwords. No system is perfectly secure; if a breach affects your information, we will notify you as the
              law requires.
            </li>
          </List>
        </Section>

        <Section title="Changes and contact">
          <p>
            If we change this policy, we will update the date at the top and, for important changes, tell you in the app
            or by email before they take effect.
          </p>
          <p>
            Questions or requests: <Mail />
          </p>
        </Section>
      </main>
    </div>
  );
}
