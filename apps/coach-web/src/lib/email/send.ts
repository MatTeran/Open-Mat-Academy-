/** Sends one email through Resend. Returns false (never throws) so the caller can offer another way. */
export async function sendEmail(message: {
  to: string;
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || 'My Gi <hello@my-gi.app>', ...message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error('Email was not accepted:', response.status);
    }
    return response.ok;
  } catch {
    console.error('Email could not be sent: no answer from the email service.');
    return false;
  }
}
