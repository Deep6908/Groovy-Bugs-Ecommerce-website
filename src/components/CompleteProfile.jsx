import React, { useState } from 'react';
import { useAccount } from '../context/AccountContext';
import { userAPI, errorMessage } from '../services/api';
export default function CompleteProfile({ onClose = () => {} }) {
  const account = useAccount();
  const [name, setName] = useState(account.user?.firstName || '');
  const [phone, setPhone] = useState(account.user?.phone || '');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  return <form className="gb-profile-form" onChange={() => setSaved(false)} onSubmit={async event => {
    event.preventDefault(); if (busy) return; setBusy(true); setError(''); setSaved(false);
    try { await userAPI.completeProfile({ firstName: name, ...(phone ? { phone } : {}) }); setSaved(true); onClose(); }
    catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  }}><label>Display name<input autoComplete="nickname" disabled={busy} value={name} onChange={e => setName(e.target.value)} maxLength={100} required /></label><label>Contact phone (optional)<input type="tel" autoComplete="tel" disabled={busy} value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} /></label>
    {error && <p role="alert" className="gb-error">{error}</p>}<button disabled={busy} className="gb-button">{busy ? 'Saving…' : 'Save profile'}</button>{saved && <p role="status">Profile saved.</p>}
  </form>;
}
