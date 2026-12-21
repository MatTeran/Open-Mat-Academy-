import { redirect } from 'next/navigation';

/** Invitations live on the simpler "Add members" page now. */
export default function InvitationsSettingsPage() {
  redirect('/members/add');
}
