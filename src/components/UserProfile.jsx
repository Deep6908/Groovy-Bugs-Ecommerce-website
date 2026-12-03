import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAccount } from '../context/AccountContext';
import { orderAPI, errorMessage } from '../services/api';
import CompleteProfile from './CompleteProfile';
import { VinylLoading } from './GrooveBug';
import { FormSkeleton, RecordSkeletons } from './LoadingSkeletons';

export function AccountLoading() {
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section">
    <h1>My account</h1>
    <div className="gb-account-layout">
      <section className="gb-account-panel"><h2>Profile</h2><VinylLoading compact>Loading account…</VinylLoading><FormSkeleton /></section>
      <section className="gb-account-panel"><h2>Order requests</h2><RecordSkeletons cardClass="gb-account-request" /></section>
    </div>
  </main>;
}

export default function UserProfile() {
  const account = useAccount(); const [page, setPage] = useState(1); const [data, setData] = useState(null); const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true; setData(null); setError('');
    orderAPI.getByUserId(account.user.clerkId, { page }).then(value => { if (active) setData(value); }).catch(failure => { if (active) setError(errorMessage(failure)); });
    return () => { active = false; };
  }, [account.user.clerkId, page, attempt]);
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section">
    <h1>My account</h1>
    <div className="gb-account-layout">
      <section className="gb-account-panel"><h2>Profile</h2><CompleteProfile key={account.identity} /></section>
      <section className="gb-account-panel"><h2>Order requests</h2>
        {error && <p role="alert">{error} <button className="gb-text-link" onClick={() => setAttempt(n => n + 1)}>Retry requests</button></p>}
        {!data && !error && <><VinylLoading compact>Loading your requests…</VinylLoading><RecordSkeletons cardClass="gb-account-request" /></>}
        {data?.orders.length === 0 && <p className="gb-muted">No requests yet.</p>}
        {data?.orders.map(order => <article className="gb-account-request" key={order._id}><Link className="gb-text-link" to={`/order-confirmation/${order._id}`}>{order.orderNumber}</Link><p>{order.requestStatus || `Historical: ${order.orderStatus}`}</p></article>)}
        {data?.pagination.totalPages > 1 && <nav className="gb-pagination" aria-label="Request pages"><button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page} of {data.pagination.totalPages}</span><button disabled={page >= data.pagination.totalPages} onClick={() => setPage(p => p + 1)}>Next</button></nav>}
      </section>
    </div>
  </main>;
}
