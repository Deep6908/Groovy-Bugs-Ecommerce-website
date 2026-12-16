import Order from '../models/Order.js';

import { emailAddress, resendTransport } from './resend.js';

export function ownerEmailService({ env = process.env, sendRequest = fetch } = {}) {
  const mail = resendTransport({ env, sendRequest });
  const to = env.OWNER_EMAIL_TO?.trim() || '';
  const staffOrigin = env.STAFF_ORIGIN?.trim();
  const origin = URL.parse(staffOrigin || '');
  const configured = Boolean(mail.configured && emailAddress.test(to) &&
    origin?.protocol === 'https:' && origin.origin === staffOrigin);

  async function attempt(order) {
    const claim = await Order.updateOne({ _id: order._id, ownerEmailStatus: 'pending', ownerEmailAttemptedAt: { $type: 'null' } },
      { $set: { ownerEmailAttemptedAt: new Date() } });
    if (!claim.modifiedCount) {
      await Order.updateOne({ _id: order._id, ownerEmailStatus: 'pending', ownerEmailAttemptedAt: { $lt: new Date(Date.now() - 90000) } },
        { $set: { ownerEmailStatus: 'unknown' } });
      return;
    }
    const reference = order.orderNumber;
    const staffUrl = new URL('/admin/orders', staffOrigin);
    staffUrl.searchParams.set('request', String(order._id));
    const status = await mail.send({
      to: [to],
      subject: `Groovy Bugz order request ${reference}`,
      text: `New order request ${reference}\n\nOpen the staff dashboard to review it:\n${staffUrl.href}`,
    }, `groovy-bugz-request/${reference}`);
    await Order.updateOne({ _id: order._id, ownerEmailStatus: 'pending' }, { $set: { ownerEmailStatus: status } });
  }

  return { configured, attempt };
}
