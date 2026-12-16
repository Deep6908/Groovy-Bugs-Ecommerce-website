import React, { useRef, useState } from 'react';
import { useClerk } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';
import { useAccount } from '../context/AccountContext';
import { errorMessage, orderAPI } from '../services/api';

export default function ClaimRequest({ orderId, token, onClaimed }) {
  const { user } = useAccount();
  const { openUserProfile } = useClerk();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const claim = async event => {
    event.preventDefault();
    if (lock.current) return;
    const match = /^([a-f\d]{24})\.([\w-]{43})$/u.exec(code.trim());
    if (!orderId && !match) { setError('Enter the private recovery code from your confirmation or from our team.'); return; }
    const id = orderId || match[1];
    lock.current = true;
    setError('');
    setBusy(true);
    try {
      const { order } = await orderAPI.claim(id, token || match[2], user.clerkId);
      if (order?._id !== id) throw new Error('Unexpected request record');
      sessionStorage.removeItem(`request-access:${id}`);
      onClaimed?.();
      navigate(`/profile?request=${id}`, { replace: !!orderId });
    } catch (failure) { setError(errorMessage(failure)); }
    finally { lock.current = false; setBusy(false); }
  };
  return <form className="gb-request-form" onSubmit={claim}>
    {orderId && <h1>Add guest request to your account</h1>}
    <p>Verify the phone number you used at checkout in your sign-in settings, then add the request to My Requests.</p>
    <button type="button" className="gb-text-link" onClick={() => openUserProfile()}>Open sign-in settings</button>
    {!orderId && <label>Private recovery code<input value={code} onChange={event => setCode(event.target.value)}
      autoComplete="off" spellCheck={false} maxLength={68} required disabled={busy} /></label>}
    {error && <p role="alert" className="gb-error">{error}</p>}
    <button className="gb-button" disabled={busy}>{busy ? 'Adding request…' : 'Add to My Requests'}</button>
  </form>;
}
