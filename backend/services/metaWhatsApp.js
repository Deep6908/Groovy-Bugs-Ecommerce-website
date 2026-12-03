export function createMetaWhatsAppTransport(env = process.env, sendRequest = fetch) {
  if (env.WHATSAPP_TRANSPORT !== 'meta') return null;

  const {
    WHATSAPP_ACCESS_TOKEN: token,
    WHATSAPP_PHONE_NUMBER_ID: senderId,
    WHATSAPP_GRAPH_VERSION: version,
    WHATSAPP_TEMPLATE_NAME: template,
    WHATSAPP_TEMPLATE_LANGUAGE: language,
  } = env;
  if (!token?.trim() || !/^\d+$/u.test(senderId || '') || !/^v\d+\.\d+$/u.test(version || '') ||
      !/^[a-z\d_]+$/u.test(template || '') || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/u.test(language || '')) return null;

  const url = `https://graph.facebook.com/${version}/${senderId}/messages`;
  return {
    configured: true,
    async send({ to, reference, signal }) {
      const response = await sendRequest(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token.trim()}`, 'Content-Type': 'application/json' },
        redirect: 'error',
        signal,
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: to.slice(1),
          type: 'template',
          template: {
            name: template,
            language: { code: language },
            components: [{ type: 'body', parameters: [{ type: 'text', text: reference }] }],
          },
        }),
      });
      const data = await response.json().catch(() => null);
      const id = data?.messages?.[0]?.id;
      if (response.ok && typeof id === 'string' && id.startsWith('wamid.')) return { status: 'accepted', messageId: id };
      const code = data?.error?.code;
      if ([400, 401, 403, 404, 429].includes(response.status) && Number.isInteger(code)) {
        const rateLimited = response.status === 429 || [130429, 131056].includes(code);
        return { status: 'failed', retryable: rateLimited, code: rateLimited ? 'provider_rate_limit' : 'provider_rejected' };
      }
      return { status: 'unknown', code: 'provider_outcome_unknown' };
    },
  };
}
