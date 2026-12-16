import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useRef } from 'react';
import { useClerk } from '@clerk/clerk-react';
import { ArrowLeft, ArrowUpRight, ChevronRight, SlidersHorizontal, Check, Clock, HelpCircle, LogOut, Package, Plus, Search, User, XCircle } from 'lucide-react';
import { useAccount } from '../context/AccountContext';
import { orderAPI, errorMessage } from '../services/api';
import { catalogTitle, itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import { buildWhatsAppEnquiryUrl } from '../services/whatsapp';
import CompleteProfile from './CompleteProfile';
import ClaimRequest from './ClaimRequest';
import { VinylLoading } from './GrooveBug';
import { RecordSkeletons } from './LoadingSkeletons';
import './UserProfile.css';

const statuses = { submitted: 'Awaiting review', contacted: 'Contacted', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled' };
const date = value => {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(parsed) : 'Date unavailable';
};
const reference = order => {
  const full = order.orderNumber || order._id;
  return full.length > 20 ? `GB-${new Date(order.createdAt).getFullYear() || 'REF'}-${full.slice(-8).toUpperCase()}` : full;
};
const statusLabel = order => statuses[order.requestStatus] || `Historical · ${order.orderStatus || 'Status unavailable'}`;
function Status({ order }) {
  const Icon = order.requestStatus === 'confirmed' ? Check : ['cancelled', 'declined'].includes(order.requestStatus) ? XCircle : Clock;
  return <span className="gb-member-status" data-status={order.requestStatus}><Icon size={13} aria-hidden="true" />{statusLabel(order)}</span>;
}
function ItemImage({ item }) {
  const [failed, setFailed] = useState(false);
  return <div className="gb-member-image">{item?.image && !failed ? <img src={item.image} alt="" loading="lazy" onError={() => setFailed(true)} /> : <Package size={26} aria-hidden="true" />}</div>;
}
export function AccountLoading() {
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section"><h1>My account</h1><VinylLoading compact>Loading your account…</VinylLoading><RecordSkeletons cardClass="gb-account-request" /></main>;
}
function RequestDetails({ id, back }) {
  const account = useAccount();
  const heading = useRef(null);
  const [state, setState] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    orderAPI.getById(id, undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ ...data, id });
    }).catch(error => { if (!controller.signal.aborted) setState({ error: errorMessage(error), id }); });
    return () => controller.abort();
  }, [id, account.identity, attempt]);
  useEffect(() => { if (state?.order) heading.current?.focus(); }, [state?.order]);
  if (!state || state.id !== id) return <VinylLoading compact>Loading request details…</VinylLoading>;
  if (state.error) return <div role="alert" className="gb-member-empty"><p>{state.error}</p><button className="gb-text-link" onClick={() => setAttempt(n => n + 1)}>Retry request</button><button className="gb-text-link" onClick={back}>Back to my requests</button></div>;
  const order = state.order;
  const fullReference = order.orderNumber || order._id;
  const enquiryUrl = buildWhatsAppEnquiryUrl(state.manualWhatsAppUrl, fullReference);
  const delivery = order.delivery || order.shippingAddress;
  const address = [delivery?.address || delivery?.addressLine1, delivery?.addressLine2, delivery?.city, delivery?.state, delivery?.postalCode, delivery?.country].filter(Boolean).join(', ');
  return <>
    <button className="gb-text-link gb-member-back" onClick={back}><ArrowLeft size={16} aria-hidden="true" />My requests</button>
    <header className="gb-member-detail-heading"><div><h2 ref={heading} tabIndex={-1}>Request {reference(order)}</h2><p className="gb-muted">Requested on {date(order.createdAt)}</p></div><Status order={order} /></header>
    <div className="gb-member-detail-grid"><div>
      <ul className="gb-member-items">{(order.items || []).map((item, index) => <li key={index}>
        <ItemImage item={item} /><div><h3>{catalogTitle(item, true) || 'Requested item'}</h3><p>Quantity {item.quantity} {optionLabel(item.options) || item.size ? `· ${optionLabel(item.options) || item.size}` : ''}</p><p className="gb-muted">{itemPrice(item)}</p>
          {item.mode === 'custom' && <strong className="gb-member-custom-label">Custom design</strong>}
          {item.customization && <p className="gb-member-note">{item.customization}</p>}
          {item.printText && <p className="gb-member-note">Print text · {item.printText}</p>}
          {item.preferredColor && <p>Preferred colour · {item.preferredColor}</p>}
          {item.referenceCount > 0 && <p>{item.referenceCount} reference {item.referenceCount === 1 ? 'image' : 'images'} attached</p>}
          {item.deliveryRule === 'kolkata' && <p className="gb-member-custom-label">Kolkata delivery only</p>}
        </div></li>)}</ul>
      <section className="gb-member-section"><h3>Request history</h3>{order.statusHistory?.length ? <ol className="gb-member-history">{order.statusHistory.map((event, i) => <li key={i}><span>{statuses[event.status] || event.status}</span><time>{date(event.timestamp)}</time></li>)}</ol> : <p className="gb-muted">No status history recorded for this request.</p>}</section>
      {order.specialInstructions && <section className="gb-member-section"><h3>Your notes</h3><p className="gb-member-note">{order.specialInstructions}</p></section>}
    </div><aside className="gb-member-summary"><h3>Request summary</h3><dl><div><dt>Reference</dt><dd>{reference(order)}</dd></div><div><dt>Date</dt><dd>{date(order.createdAt)}</dd></div><div><dt>Status</dt><dd>{statusLabel(order)}</dd></div>{order.pricing && <div><dt>Estimated items</dt><dd>{totalsLabel(order.pricing)}</dd></div>}</dl><p className="gb-muted">We confirm the final price, shipping and prepayment instructions with you.</p>
      <details><summary>Full reference</summary><p className="gb-member-note">{fullReference}</p></details>
      <section className="gb-member-section"><h3>Contact and delivery</h3><p>{order.contact?.name || delivery?.fullName}</p><p>{order.contact?.phone || delivery?.phone}</p><p className="gb-member-note">{address || 'Delivery to be discussed with our team.'}</p></section>
      {enquiryUrl && <a className="gb-button" href={enquiryUrl} target="_blank" rel="noopener noreferrer">Chat on WhatsApp <ArrowUpRight size={16} aria-hidden="true" /></a>}
      <Link className="gb-text-link" to="/contact">Ask about this request</Link>
    </aside></div>
  </>;
}

export default function UserProfile() {
  const account = useAccount();
  const { signOut } = useClerk();
  const [params, setParams] = useSearchParams();
  const section = params.get('section') === 'personal' ? 'personal' : 'requests';
  const selected = params.get('request');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);
  const [savedProfile, setSavedProfile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    let active = true;
    setData(null); setError('');
    async function load() {
      const orders = [];
      let current = 1;
      let totalPages = 1;
      do {
        const result = await orderAPI.getByUserId(account.user.clerkId, { page: current, limit: 100 });
        if (!active) return;
        orders.push(...result.orders);
        totalPages = result.pagination.totalPages;
        current += 1;
      } while (current <= totalPages);
      if (active) setData({ identity: account.identity, orders });
    }
    load().catch(failure => { if (active) setError(errorMessage(failure)); });
    return () => { active = false; };
  }, [account.user.clerkId, account.identity, attempt]);
  const orders = data?.identity === account.identity ? data.orders : [];
  const query = search.trim().toLowerCase();
  const matches = orders.filter(order => (!status || order.requestStatus === status) && (!query || [reference(order), order.orderNumber, ...(order.items || []).flatMap(item => [item.name, item.designName, item.customization, optionLabel(item.options)])].filter(Boolean).join(' ').toLowerCase().includes(query)))
    .sort((a, b) => (sort === 'oldest' ? 1 : -1) * (new Date(a.createdAt) - new Date(b.createdAt)) || a._id.localeCompare(b._id));
  const totalPages = Math.max(1, Math.ceil(matches.length / 8));
  const visiblePage = Math.min(page, totalPages);
  const name = savedProfile?.firstName || account.user.firstName || 'Your account';
  const openSection = value => setParams(value === 'personal' ? { section: 'personal' } : {});
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-member">
    <aside className="gb-member-nav"><div className="gb-member-identity"><span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><div><strong>{name}</strong><p>Customer account</p></div></div>
      <nav aria-label="Account navigation"><button aria-label="My requests" aria-current={section === 'requests' ? 'page' : undefined} onClick={() => openSection('requests')}><Package size={18} aria-hidden="true" />My requests</button><button aria-label="Personal details" aria-current={section === 'personal' ? 'page' : undefined} onClick={() => openSection('personal')}><User size={18} aria-hidden="true" />Personal details</button><Link to="/contact"><HelpCircle size={18} aria-hidden="true" />Help &amp; support</Link></nav>
      <button className="gb-member-signout" onClick={() => signOut({ redirectUrl: '/' })}><LogOut size={18} aria-hidden="true" />Sign out</button>
    </aside>
    <div className="gb-member-content">
      {section === 'personal' ? <><header className="gb-member-heading"><div><h1>Personal details</h1><p className="gb-muted">Keep your contact details up to date.</p></div></header><section className="gb-member-personal"><div className="gb-member-identity"><span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><strong>{name}</strong></div>{editing ? <CompleteProfile key={account.identity} initialProfile={savedProfile} disableUnchanged onCancel={() => setEditing(false)} onSaved={profile => { account.updateProfile(profile); setSavedProfile(profile); setEditing(false); }} /> : <><dl className="gb-member-profile-values"><dt>Display name</dt><dd>{name}</dd><dt>Contact phone</dt><dd>{(savedProfile || account.user).phone || 'Not provided'}</dd></dl><button className="gb-button" onClick={() => setEditing(true)}>Edit profile</button>{savedProfile && <p role="status">Profile saved.</p>}</>}<button className="gb-text-link gb-member-profile-signout" onClick={() => signOut({ redirectUrl: '/' })}><LogOut size={16} aria-hidden="true" />Sign out</button></section></> : selected ? <RequestDetails key={selected} id={selected} back={() => setParams({})} /> : <>
      <header className="gb-member-heading"><div><h1>My requests</h1><p className="gb-muted">Your designs, details and updates, all in one place.</p></div><Link className="gb-button" to="/shop"><Plus size={16} aria-hidden="true" />New request</Link></header>
      <details className="gb-product-notes gb-member-guest-request"><summary>Add a guest request</summary><ClaimRequest onClaimed={() => setAttempt(n => n + 1)} /></details>
      {error ? <div role="alert" className="gb-member-empty"><p>{error}</p><button className="gb-text-link" onClick={() => setAttempt(n => n + 1)}>Retry requests</button></div> : !data ? <><VinylLoading compact>Loading your requests…</VinylLoading><RecordSkeletons cardClass="gb-account-request" /></> : <>
        <div className="gb-member-stats" aria-label="Request overview">{[[Package, 'Total requests', orders.length, ''], [Clock, 'Awaiting review', orders.filter(order => order.requestStatus === 'submitted').length, 'submitted'], [Check, 'Confirmed', orders.filter(order => order.requestStatus === 'confirmed').length, 'confirmed'], [XCircle, 'Declined', orders.filter(order => order.requestStatus === 'declined').length, 'declined']].map(([Icon, label, count, value]) => <button type="button" key={label} aria-label={`${label} ${count}`} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); }}><Icon size={23} aria-hidden="true" /><span>{label}<strong>{count}</strong></span></button>)}</div>
        <div className="gb-member-filters" data-expanded={filtersOpen}><label className="gb-member-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search your requests</span><input type="search" aria-label="Search your requests" placeholder="Search requests…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label><button className="gb-member-filter-toggle gb-button gb-outline" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(value => !value)}><SlidersHorizontal size={16} aria-hidden="true" />Filters</button><label className="gb-member-filter-option"><span className="sr-only">Request status</span><select aria-label="Request status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="gb-member-filter-option"><span className="sr-only">Sort requests</span><select aria-label="Sort requests" value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="latest">Latest first</option><option value="oldest">Oldest first</option></select></label></div>
        {matches.length === 0 ? <div className="gb-member-empty"><Package size={32} aria-hidden="true" /><h2>{orders.length ? 'No matching requests' : 'Your next favourite starts here.'}</h2><p>{orders.length ? 'Try another product, reference or status.' : 'Explore our designs or bring an idea of your own.'}</p>{orders.length ? <button className="gb-text-link" onClick={() => { setSearch(''); setStatus(''); setPage(1); }}>Clear filters</button> : <Link className="gb-button" to="/shop">Explore designs</Link>}</div> : <>
          <p className="gb-member-result-count" aria-live="polite">{matches.length} {matches.length === 1 ? 'request' : 'requests'}</p>
          <ul className="gb-member-requests">{matches.slice((visiblePage - 1) * 8, visiblePage * 8).map(order => <li key={order._id}><Link className="gb-member-request-link" to={`?request=${encodeURIComponent(order._id)}`} aria-label={`View details for ${reference(order)}`}><ItemImage item={order.items?.[0]} /><div className="gb-member-request-copy"><h2>{catalogTitle(order.items?.[0] || {}, true) || 'Requested items'}{order.items?.length > 1 ? ` + ${order.items.length - 1} more` : ''}</h2><p className="gb-muted">{date(order.createdAt)} · {(order.items || []).reduce((sum, item) => sum + item.quantity, 0)} {(order.items || []).reduce((sum, item) => sum + item.quantity, 0) === 1 ? 'item' : 'items'}</p><p className="gb-member-reference">Ref: {reference(order)}</p><Status order={order} /></div><ChevronRight size={20} aria-hidden="true" /></Link></li>)}</ul>
          {totalPages > 1 && <nav className="gb-pagination" aria-label="Request pages"><button disabled={visiblePage <= 1} onClick={() => setPage(visiblePage - 1)}>Previous</button><span>Page {visiblePage} of {totalPages}</span><button disabled={visiblePage >= totalPages} onClick={() => setPage(visiblePage + 1)}>Next</button></nav>}
        </>}
      </>}
      </>}
    </div>
  </main>;
}
