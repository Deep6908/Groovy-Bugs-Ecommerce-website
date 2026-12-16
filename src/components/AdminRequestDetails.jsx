import React, { useState } from 'react';
import { Copy, Link2, MessageCircle, Phone, X } from 'lucide-react';
import { catalogTitle, itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import { errorMessage, orderAPI } from '../services/api';

export const requestLabels = { submitted: 'Submitted', contacted: 'Contacted', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled' };
export const notificationLabels = { unconfigured: 'Automatic sending off', pending: 'Pending', processing: 'Checking outcome', failed: 'Failed', unknown: 'Outcome uncertain', accepted: 'Accepted by provider', delivered: 'Delivered' };
export const emailLabels = { pending: 'Awaiting confirmation', accepted: 'Accepted by provider', failed: 'Provider rejected email', unknown: 'Outcome uncertain' };
const contactLabels = { whatsapp: 'WhatsApp', phone: 'Phone', email: 'Email' };
const transitions = { submitted: ['contacted', 'declined', 'cancelled'], contacted: ['confirmed', 'declined', 'cancelled'], confirmed: ['cancelled'] };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const button = 'gb-button gb-outline';
const sections = [['items', 'Items'], ['customer', 'Customer'], ['alerts', 'Alerts'], ['activity', 'Activity']];

export function StaffDate({ value }) {
  const date = value && new Date(value);
  return date && Number.isFinite(date.getTime()) ? <time dateTime={date.toISOString()}>{dateTime.format(date)} IST</time> : 'Date unavailable';
}

export function RequestStatus({ order }) {
  return <span className="gb-staff-status" data-status={order.requestStatus}>{requestLabels[order.requestStatus] || `Historical · ${order.orderStatus || 'Unknown'}`}</span>;
}

function Timeline({ events, labels, viewer }) {
  return <ol className="gb-staff-timeline">
    {[...events].reverse().map((event, index) => <li key={`${event.timestamp}-${index}`}>
      <div><strong>{labels[event.status] || event.status}</strong> <StaffDate value={event.timestamp} /></div>
      <p className="gb-muted">{event.actor === 'submission' ? 'Automatic alert' : event.actor === 'guest' || event.status === 'submitted' ? 'Customer' : event.actor === viewer ? 'You' : event.actor || 'Actor not recorded'}</p>
      {event.note && <p className="gb-staff-note">{event.note}</p>}
      {event.code && <p className="gb-muted">{event.code.replaceAll('_', ' ')}</p>}
    </li>)}
  </ol>;
}

export default function AdminRequestDetails({ order, headingRef, close, busy, feedback, onFeedback, saveStatus, download, retryWhatsApp, manual, viewer }) {
  const [note, setNote] = useState('');
  const [claim, setClaim] = useState(null);
  const [issuing, setIssuing] = useState(false);
  const notification = order.notification;
  const delivery = order.contractVersion === 2 ? order.delivery : order.shippingAddress;
  const street = [delivery?.address || delivery?.addressLine1, delivery?.addressLine2].filter(Boolean);
  const locality = [delivery?.city, delivery?.state, delivery?.postalCode, delivery?.country].filter(Boolean);
  const statusActions = transitions[order.requestStatus] || [];

  const copy = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      onFeedback({ tone: 'success', title: `${label} copied` });
    } catch {
      onFeedback({ tone: 'error', title: `Couldn’t copy ${label.toLowerCase()}`, message: 'Try again, or select the reference and copy it manually.' });
    }
  };
  const copyLink = () => {
    const link = new URL('/admin/orders', window.location.origin);
    link.searchParams.set('request', order._id);
    copy(link.href, 'Staff link');
  };
  const issueClaim = async () => {
    setIssuing(true);
    setClaim(null);
    try { setClaim(await orderAPI.issueClaimCode(order._id, viewer)); }
    catch (error) { onFeedback({ tone: 'error', title: 'Couldn’t create claim code', message: errorMessage(error) }); }
    finally { setIssuing(false); }
  };

  return <article className="gb-staff-detail" aria-label="Request details">
    <header className="gb-staff-detail-header">
      <div className="gb-staff-detail-title">
        <h2 ref={headingRef} tabIndex={-1} id="staff-request-heading">Request details</h2>
        <button type="button" className={button} onClick={close}><X size={16} aria-hidden="true" />Close details</button>
      </div>
      <div className="gb-staff-detail-meta">
        <p className="gb-staff-reference">{order.orderNumber}</p>
        <div className="gb-staff-copy">
          <button type="button" aria-label="Copy request reference" title="Copy request reference" onClick={() => copy(order.orderNumber, 'Request reference')}><Copy size={16} aria-hidden="true" /></button>
          <button type="button" aria-label="Copy staff link" title="Copy staff link" onClick={copyLink}><Link2 size={17} aria-hidden="true" /></button>
        </div>
      </div>
      <nav className="gb-staff-sections" aria-label="Request sections">
        {sections.map(([id, label]) => <button type="button" key={id} onClick={() => document.getElementById(`staff-detail-${id}`)?.focus()}>{label}</button>)}
      </nav>
    </header>

    <div className="gb-staff-detail-body">
      <section className="gb-staff-workflow" aria-labelledby="staff-workflow-heading">
        <div className="gb-staff-detail-title">
          <h3 id="staff-workflow-heading">Request status</h3>
          <RequestStatus order={order} />
        </div>
        <p className="gb-muted">Received <StaffDate value={order.createdAt} /></p>
        {!order.requestStatus && <p className="gb-muted">Historical request · read-only</p>}
        {statusActions.length > 0 && <>
          <details className="gb-staff-status-note">
            <summary>Add an internal note</summary>
            <label className="gb-staff-field" htmlFor="staff-status-note">Note for this status change
              <textarea id="staff-status-note" rows={2} maxLength={500} value={note} disabled={busy} onChange={event => setNote(event.target.value)} />
            </label>
          </details>
          <div className="gb-staff-actions">
            {statusActions.map(status => <button key={status} className={status === 'contacted' || status === 'confirmed' ? 'gb-button' : button} disabled={busy}
              onClick={async () => { if (await saveStatus(status, note.trim())) setNote(''); }}>Set {status}</button>)}
          </div>
        </>}
      </section>

      <section className="gb-staff-detail-section" aria-labelledby="staff-detail-items">
        <h3 id="staff-detail-items" tabIndex={-1}>Items and pricing</h3>
        <ul className="gb-staff-items">
          {order.items.map((item, index) => <li key={item._id || index} className="gb-staff-item">
            <div className="gb-staff-detail-title"><h4>{catalogTitle(item, true)}</h4><span className="gb-staff-quantity">Qty {item.quantity}</span></div>
            {(optionLabel(item.options) || item.size) && <p>{optionLabel(item.options) || item.size}</p>}
            {item.material && <p className="gb-muted">Material · {item.material}</p>}
            {item.designName && item.designName !== item.name && <p className="gb-muted">Source design · {catalogTitle(item)}</p>}
            <p className="gb-staff-item-price">{itemPrice(item)}{item.quantity > 1 && Number.isFinite(item.price) && item.priceType !== 'quote' ? ' each' : ''}</p>
            {item.mode === 'original' && <p className="gb-muted">Original design request</p>}
            {(item.mode === 'custom' || item.customization) && <div className="gb-staff-custom-note">
              <h5>Customization</h5>
              {item.customization && <p className="gb-staff-note">{item.customization}</p>}
              {item.printText && <p className="gb-staff-note">Text to print · {item.printText}</p>}
              {item.preferredColor && <p>Preferred colour · {item.preferredColor}</p>}
              {item.references?.map((id, file) => <button className="gb-text-link" key={id} onClick={() => download(id)}>Download reference {file + 1} for item {index + 1}</button>)}
            </div>}
          </li>)}
        </ul>
        {order.specialInstructions && <div className="gb-staff-custom-note"><h4>Request notes</h4><p className="gb-staff-note">{order.specialInstructions}</p></div>}
        {order.contractVersion === 2 && <dl className="gb-staff-totals">
          <div><dt>Estimated item subtotal</dt><dd>{totalsLabel(order.pricing)}</dd></div>
          <div><dt>Shipping and final price</dt><dd>To be confirmed</dd></div>
        </dl>}
      </section>

      <section className="gb-staff-detail-section" aria-labelledby="staff-detail-customer">
        <h3 id="staff-detail-customer" tabIndex={-1}>Customer and delivery</h3>
        <div className="gb-staff-detail-grid">
          <dl className="gb-staff-facts">
            <div><dt>Customer</dt><dd>{order.contact?.name || order.shippingAddress?.fullName || 'Name not recorded'}</dd></div>
            <div><dt>Phone</dt><dd>{order.contactPhone || order.contact?.phone || order.shippingAddress?.phone || 'Not recorded'}</dd></div>
            <div><dt>Preferred contact</dt><dd>{contactLabels[order.contact?.preferredMethod] || 'Not recorded'}</dd></div>
          </dl>
          <div className="gb-staff-address">
            <h4>Delivery address</h4>
            {street.length > 0 && <p className="gb-staff-note">{street.join('\n')}</p>}
            {locality.length > 0 && <p>{locality.join(', ')}</p>}
            {!street.length && !locality.length && <p>To be discussed</p>}
          </div>
        </div>
        {order.items.some(item => item.deliveryRule === 'kolkata') && <p className="gb-staff-notice">Kolkata delivery only. Verify the address before confirming.</p>}
        {order.contactPhone && <div className="gb-staff-actions">
          <a href={'tel:' + order.contactPhone} className={button}><Phone size={16} aria-hidden="true" />Call customer</a>
          <a href={'https://wa.me/' + order.contactPhone.slice(1)} target="_blank" rel="noopener noreferrer" className={button}><MessageCircle size={16} aria-hidden="true" />Message customer on WhatsApp</a>
        </div>}
        {order.canIssueGuestClaim && <details className="gb-staff-history">
          <summary>Help a guest recover this request</summary>
          <p>Confirm the customer against the original request conversation. Share the private code only with the checkout phone number on file.</p>
          <button type="button" className={button} disabled={issuing} onClick={issueClaim}>{issuing ? 'Creating code…' : 'Create 24-hour claim code'}</button>
          {claim && <div className="gb-request-reference">
            <p>{claim.code}</p>
            <p>Expires <StaffDate value={claim.expiresAt} /></p>
            <button type="button" className={button} onClick={() => copy(claim.code, 'Claim code')}>Copy claim code</button>
          </div>}
        </details>}
      </section>

      <section className="gb-staff-detail-section" aria-labelledby="staff-detail-alerts">
        <h3 id="staff-detail-alerts" tabIndex={-1}>Owner alerts</h3>
        <div className="gb-staff-detail-grid">
          <div className="gb-staff-alert-card">
            <h4>WhatsApp alert</h4>
            <span className="gb-staff-status" data-status={notification?.status}>{notificationLabels[notification?.status] || 'Not recorded'}</span>
            <p className="gb-muted">Attempts · {notification?.attempts || 0}</p>
            {notification?.nextAttemptAt && <p className="gb-muted">Next retry · <StaffDate value={notification.nextAttemptAt} /></p>}
            {notification?.status === 'unknown' && <p className="gb-muted">Check WhatsApp before trying another send.</p>}
            <div className="gb-staff-actions">
              {retryWhatsApp && <button className={button} disabled={busy || (notification.status === 'failed' && !notification.retryable)} onClick={retryWhatsApp}>{notification.status === 'processing' ? 'Check interrupted attempt' : notification.status === 'failed' ? 'Retry eligible notification' : 'Send WhatsApp alert'}</button>}
              {manual && <a className="gb-text-link" href={manual} target="_blank" rel="noopener noreferrer">Open owner WhatsApp chat</a>}
            </div>
          </div>
          <div className="gb-staff-alert-card">
            <h4>Owner email alert</h4>
            <span className="gb-staff-status" data-status={order.ownerEmailStatus}>{emailLabels[order.ownerEmailStatus] || 'Not recorded'}</span>
            {order.ownerEmailStatus === 'accepted' && <p className="gb-muted">Inbox delivery is unverified.</p>}
          </div>
        </div>
      </section>

      <section className="gb-staff-detail-section" aria-labelledby="staff-detail-activity">
        <h3 id="staff-detail-activity" tabIndex={-1}>Activity</h3>
        <h4>Request history</h4>
        {order.statusHistory?.length ? <Timeline events={order.statusHistory} labels={requestLabels} viewer={viewer} /> : <p className="gb-muted">No request history recorded.</p>}
        <details className="gb-staff-history">
          <summary>WhatsApp alert history</summary>
          {notification?.history?.length ? <Timeline events={notification.history} labels={notificationLabels} viewer={viewer} /> : <p className="gb-muted">No WhatsApp attempts recorded.</p>}
        </details>
      </section>
    </div>

    {feedback && <div className="gb-staff-feedback" data-tone={feedback.tone} role={feedback.tone === 'error' ? 'alert' : 'status'}>
      <div><strong>{feedback.title}</strong>{feedback.message && <p>{feedback.message}</p>}</div>
      <button type="button" aria-label="Dismiss feedback" onClick={() => onFeedback(null)}><X size={17} aria-hidden="true" /></button>
    </div>}
  </article>;
}
