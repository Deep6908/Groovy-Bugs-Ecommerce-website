export const emailAddress = /^[^\s@<>,;:"\\]+@[^\s@<>,;:"\\]+\.[^\s@<>,;:"\\]+$/u;

export function resendTransport({ env = process.env, sendRequest = fetch } = {}) {
  const token = env.RESEND_API_KEY?.trim();
  const from = env.OWNER_EMAIL_FROM?.trim() || '';
  return {
    configured: Boolean(token && emailAddress.test(from)),
    async send(message, idempotencyKey) {
      try {
        const response = await sendRequest('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
          body: JSON.stringify({ from, ...message }),
        });
        if (response.ok) {
          const result = await response.json();
          return typeof result?.id === 'string' && result.id.trim() ? 'accepted' : 'unknown';
        }
        await response.body?.cancel();
        if (response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) return 'failed';
      } catch {
        // The provider may have accepted the email before the connection failed.
      }
      return 'unknown';
    },
  };
}
