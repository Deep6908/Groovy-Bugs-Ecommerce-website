import { asyncRoute, fail, fields, text } from '../lib/validation.js';
import { emailAddress } from '../services/resend.js';
import { contactEmail, contactTopics, contactMessageLimit } from '../../shared/contact.js';

const subjects = { question: 'Customer question', feedback: 'Customer feedback', review: 'Customer review' };

export const sendContact = asyncRoute(async (req, res) => {
  const body = fields(req.body, ['email', 'message', 'topic']);
  const replyTo = text(body.email, 'email address', 254);
  if (!emailAddress.test(replyTo)) fail('Enter a valid email address.');
  if (typeof body.topic !== 'string' || !Object.hasOwn(contactTopics, body.topic)) fail('Choose a message topic.');
  const message = text(body.message, 'message', contactMessageLimit);
  const key = req.get('Idempotency-Key');
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(key || '')) fail('Invalid message reference.');

  const mail = req.app.locals.contactMail;
  if (!mail.configured) fail('Online sending is unavailable.', 503);
  const status = await mail.send({
    to: [contactEmail],
    reply_to: replyTo,
    subject: `Groovy Bugz | ${subjects[body.topic]}`,
    text: `Reply to: ${replyTo}\n\n${message}`,
  }, `groovy-bugz-contact/${key}`);
  if (status === 'failed') fail('We couldn’t send your note. Your draft is still here.', 502);
  if (status !== 'accepted') fail('We couldn’t confirm your note was sent. You can retry without retyping it.', 503);
  res.status(202).json({ accepted: true });
});
