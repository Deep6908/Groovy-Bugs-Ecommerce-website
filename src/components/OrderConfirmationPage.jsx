import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAccount } from '../context/AccountContext';
import { orderAPI, errorMessage } from '../services/api';
import { catalogTitle, itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import { GrooveBug, VinylLoading } from './GrooveBug';
import { RecordSkeletons, SkeletonLine } from './LoadingSkeletons';
export const notificationLabel = status => ({ unconfigured: 'Automatic WhatsApp sending is unconfigured.', pending: 'Owner notification is pending.', processing: 'Notification outcome is being checked.', accepted: 'The provider accepted the notification. Delivery is not verified.', delivered: 'Notification delivery was verified.', failed: 'Owner notification failed. Your request remains saved.', unknown: 'Notification outcome is uncertain. Your request remains saved.' }[status] || 'Notification state is unavailable for this historical record.');
export default function OrderConfirmationPage() {
  const { orderId } = useParams(); const account = useAccount();
  const [state, setState] = useState({}); const [retry, setRetry] = useState(0); const [opened, setOpened] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => {
    const controller = new AbortController(); setState({}); setOpened(false); setCopyStatus('');
    if (account.status !== 'ready') return () => controller.abort();
    orderAPI.getById(orderId, sessionStorage.getItem(`request-access:${orderId}`), controller.signal)
      .then(data => {
        if (data?.order?._id !== orderId) throw new Error('Unexpected request record');
        if (!controller.signal.aborted) setState({ ...data, orderId, identity: account.identity });
      })
      .catch(error => { if (!controller.signal.aborted) setState({ error: errorMessage(error), orderId, identity: account.identity }); });
    return () => controller.abort();
  }, [orderId, account.identity, account.status, retry]);
  if (account.status === 'error') return <main id="main-content" className="gb-wrap gb-section" role="alert">{account.error} <button className="gb-text-link" onClick={account.retry}>Retry account</button></main>;
  if (account.status !== 'ready' || state.orderId !== orderId || state.identity !== account.identity || (!state.order && !state.error)) return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-narrow space-y-5">
    <SkeletonLine size="title" width="58%" />
    <div className="gb-request-reference"><VinylLoading>Loading saved request…</VinylLoading><SkeletonLine width="46%" /></div>
    <RecordSkeletons cardClass="gb-cart-item" count={1} />
  </main>;
  if (state.error) return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-narrow" role="alert">{state.error} <button className="gb-text-link" onClick={() => setRetry(n => n + 1)}>Retry request lookup</button></main>;
  const order = state.order;
  const copyReference = async () => {
    try { await navigator.clipboard.writeText(order.orderNumber); setCopyStatus('Reference copied.'); }
    catch { setCopyStatus('Select the reference above to copy it.'); }
  };
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-narrow space-y-5"><div className="gb-saved-heading"><GrooveBug saved /><h1>Request saved</h1></div>
    <p>Your request is saved. Our team will confirm availability, customization details, the final price and shipping charges before sharing payment instructions.</p>
    <section className="gb-request-reference" aria-label="Request reference">
      <p>Reference: <strong>{order.orderNumber}</strong></p><button type="button" className="gb-button gb-outline" onClick={copyReference}>Copy reference</button>
      {copyStatus && <p role="status">{copyStatus}</p>}
      {state.manualWhatsAppUrl && <div className="gb-share-request">
        <a className="gb-button" href={state.manualWhatsAppUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>Share this request on WhatsApp</a>
        <p className="gb-muted">Optional. Press Send in WhatsApp to share your saved request.</p>
        {opened && <p role="status">Press Send in WhatsApp to finish sharing.</p>}
      </div>}
    </section>
    {order.items.map((item, i) => <article className="gb-cart-item" key={i}><h2>{catalogTitle(item, true)} × {item.quantity}</h2><p>{optionLabel(item.options) || item.size}</p><p>{itemPrice(item)}</p>{item.mode === 'custom' && <p>Customization review pending{item.customization ? ` · ${item.customization}` : ''}{item.referenceCount ? ` · ${item.referenceCount} reference image(s)` : ''}</p>}</article>)}
    {order.pricing && <p className="gb-price">Estimated item subtotal · {totalsLabel(order.pricing)}</p>}
    <p>Shipping calculated separately.</p>
    <p>Request status: {order.requestStatus || `Historical: ${order.orderStatus}`}</p>
    <p><Link className="gb-text-link" to="/shop">Continue browsing</Link></p>
  </main>;
}
