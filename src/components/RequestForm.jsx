import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAccount } from '../context/AccountContext';
import { useCart, cartItemIssue, cartPayload } from '../context/CartContext';
import { orderAPI, errorMessage, getGuestSession, sessionFailed } from '../services/api';
import { authLink } from '../services/authReturn';
import LoadingStatus from './GrooveBug';
export default function RequestForm({ visible, draftWhileLoading = false, headingRef }) {
  const account = useAccount(); const cart = useCart(); const navigate = useNavigate();
  const storageKey = `request-draft:${account.identity}`;
  const intentKey = `request-intent:${account.identity}`;
  const read = key => { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; } };
  const [form, setForm] = useState(() => read(storageKey) || {
    name: [account.user?.firstName, account.user?.lastName].filter(Boolean).join(' '), phone: account.user?.phone || '',
    preferredMethod: 'whatsapp', city: '', state: '', postalCode: '', address: '', notes: '',
  });
  const [pending, setPending] = useState(() => read(intentKey));
  const [busy, setBusy] = useState(false); const lock = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [error, setError] = useState('');
  const [reauthenticate, setReauthenticate] = useState(false);
  const signIn = authLink('/sign-in', '/cart/review');
  const restricted = cart.cart.some(item => item.deliveryRule === 'kolkata');
  const blocked = !pending && cart.cart.some(cartItemIssue);
  const submit = async event => {
    event.preventDefault();
    if (lock.current || account.status !== 'ready' || cart.loading || blocked || (!cart.cart.length && !pending)) return;
    lock.current = true; setBusy(true); setError(''); setReauthenticate(false);
    try {
      let intent = pending;
      if (!intent) {
        if (!cart.cart.length) throw new Error('empty');
        intent = { key: crypto.randomUUID(), items: structuredClone(cart.cart), payload: { items: cartPayload(cart.cart),
          contact: { name: form.name, phone: form.phone, preferredMethod: form.preferredMethod },
          delivery: { city: form.city, state: form.state, postalCode: form.postalCode, address: form.address }, notes: form.notes } };
        sessionStorage.setItem(intentKey, JSON.stringify(intent)); setPending(intent);
      }
      const guestToken = !account.user ? await getGuestSession() : undefined;
      if (!active.current) return;
      const result = await orderAPI.createRequest(intent.payload, intent.key, guestToken, account.user?.clerkId ?? null);
      if (!active.current) return;
      if (!result.saved || !result.request?._id) throw new Error('unacknowledged');
      if (result.requestToken) sessionStorage.setItem(`request-access:${result.request._id}`, result.requestToken);
      // Cart failures never invalidate a saved request. Revision checks preserve newer edits.
      try { await cart.acceptSubmission(intent.items); } catch { /* cart remains recoverable */ }
      if (!active.current) return;
      sessionStorage.removeItem(intentKey); sessionStorage.removeItem(storageKey);
      setPending(null); navigate(`/order-confirmation/${result.request._id}`);
    } catch (failure) {
      if (!active.current) return;
      const status = failure.response?.status;
      if (status === 400 || status === 422) { sessionStorage.removeItem(intentKey); setPending(null); }
      if (account.user && sessionFailed(failure)) setReauthenticate(true);
      // Timeout/503/network errors retain the original payload and key for recovery.
      setError(errorMessage(failure));
    } finally { lock.current = false; setBusy(false); }
  };
  const change = event => {
    const next = { ...form, [event.target.name]: event.target.value }; setForm(next); sessionStorage.setItem(storageKey, JSON.stringify(next));
  };
  const textField = (name, label, required, autocomplete) => <label key={name}>{label}<input name={name} autoComplete={autocomplete} value={form[name]} onChange={change} required={required} maxLength={name === 'address' ? 300 : 100} /></label>;
  if (!visible) {
    return pending && !cart.cart.length && !cart.loading && account.status === 'ready'
      ? <Link className="gb-text-link" to="/cart/review" state={{ focusCart: true }}>Recover pending request</Link>
      : null;
  }
  if (!cart.cart.length && !pending && !draftWhileLoading) return null;
  return <form onSubmit={submit} className="gb-request-form">
    <h2 ref={headingRef} tabIndex={-1}>Contact and delivery</h2><p className="gb-muted">Send your request now. We’ll confirm your details and send payment instructions separately.</p>
    {pending && !busy && <p role="status">Retry checks the same request without creating another. Your original selections and details will be used.</p>}
    <fieldset disabled={busy || !!pending}>
      {textField('name', 'Your name', true, 'name')}
      <label htmlFor="request-phone">Phone with country code</label><input id="request-phone" name="phone" type="tel" autoComplete="tel" aria-describedby="request-phone-hint" value={form.phone} onChange={change} required maxLength={30} /><p id="request-phone-hint" className="gb-muted">For example, +91 98765 43210.</p>
      <label>Preferred contact<select name="preferredMethod" value={form.preferredMethod} onChange={change}><option value="whatsapp">WhatsApp</option><option value="phone">Phone</option></select></label>
      {restricted && <div className="gb-delivery-fields">
        {textField('city', 'Delivery city for Kolkata-only posters', true, 'address-level2')}
        {textField('address', 'Delivery address in Kolkata', true, 'street-address')}
      </div>}
      <details className="gb-product-notes"><summary>Delivery details and notes (optional)</summary><div className="gb-delivery-fields">
        {!restricted && textField('city', 'Delivery city', false, 'address-level2')}
        {textField('state', 'State', false, 'address-level1')}
        {textField('postalCode', 'PIN code', false, 'postal-code')}
        {!restricted && textField('address', 'Delivery address', false, 'street-address')}
        <label>Additional notes<textarea name="notes" rows={3} maxLength={1000} value={form.notes} onChange={change} /></label>
      </div></details>
    </fieldset>
    {account.identity === 'guest' && <p>You can continue as a guest.{!pending && <> Already have an account? <Link className="gb-text-link" to={signIn}>Sign in</Link></>}</p>}
    {error && <div role="alert" className="gb-error">{error} {reauthenticate && <Link className="gb-text-link" to={signIn}>Sign in again</Link>} {!pending && <Link className="gb-text-link" to="/cart" state={{ focusCart: true }}>Edit cart</Link>}</div>}
    {busy && <LoadingStatus>Saving your request…</LoadingStatus>}
    {blocked && <p className="gb-error" role="status">Update or remove the marked selections in your cart to continue.</p>}
    <button className="gb-button" disabled={busy || account.status !== 'ready' || cart.loading || blocked || (!cart.cart.length && !pending)}>{pending && !busy ? 'Retry request' : 'Submit order request'}</button>
  </form>;
}
