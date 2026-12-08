import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAccount } from '../context/AccountContext';
import { orderAPI, productAPI, referenceAPI, errorMessage } from '../services/api';
import { itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import { notificationLabel } from './OrderConfirmationPage';
import { toast } from 'react-toastify';
import { VinylLoading } from './GrooveBug';
import { RecordSkeletons } from './LoadingSkeletons';
const transitions = { submitted: ['contacted', 'declined', 'cancelled'], contacted: ['confirmed', 'declined', 'cancelled'], confirmed: ['cancelled'], declined: [], cancelled: [] };
const panel = 'gb-staff-panel';
const button = 'gb-button gb-outline';
const emailLabels = { pending: 'Pending', accepted: 'Accepted by provider', failed: 'Failed', unknown: 'Outcome uncertain' };

export function StaffLoading() {
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-staff">
    <h1>Staff dashboard</h1>
    <VinylLoading compact>Checking staff access…</VinylLoading>
    <RecordSkeletons cardClass={panel} />
  </main>;
}

export default function AdminOrdersPage() {
  const account = useAccount(); const [query] = useSearchParams();
  const [tab, setTab] = useState('orders'); const [searchDraft, setSearchDraft] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', notification: '', emailAlert: '', page: 1 });
  const [productPage, setProductPage] = useState(1);
  const [data, setData] = useState(null); const [products, setProducts] = useState(null);
  const [selected, setSelected] = useState(null); const [manual, setManual] = useState(null);
  const [detailState, setDetailState] = useState(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0); const actionLock = useRef(false); const mounted = useRef(false); const detailRequest = useRef(null);
  const detailHeading = useRef(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setProducts(null); setError(''); setLoading(true);
    if (account.user?.role !== 'admin') return () => controller.abort();
    const { emailAlert, ...requestFilters } = filters;
    if (emailAlert) requestFilters.emailAlert = emailAlert;
    const request = tab === 'orders' ? orderAPI.getAll({ ...requestFilters, limit: 20 }, controller.signal) : productAPI.getAllAdmin({ page: productPage, limit: 20 }, controller.signal);
    request.then(value => { if (!controller.signal.aborted) (tab === 'orders' ? setData : setProducts)(value); })
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [account.identity, account.user?.role, tab, filters, productPage, refresh]);
  const detail = useCallback(async (id, reveal = true) => {
    detailRequest.current?.abort();
    setSelected(null); setManual(null); setDetailState(id ? { id, loading: true } : null);
    if (!id) return;
    const controller = new AbortController(); detailRequest.current = controller;
    try {
      const value = await orderAPI.getById(id, null, controller.signal);
      if (!controller.signal.aborted) {
        if (value?.order?._id !== id) throw new Error('Unexpected request record');
        setSelected(value.order); setManual(value.manualWhatsAppUrl); setDetailState({ id, reveal });
      }
    } catch (failure) {
      if (!controller.signal.aborted) setDetailState({ id, error: errorMessage(failure) });
    }
  }, []);
  const linkedRequest = query.get('request');
  useEffect(() => {
    if (account.user?.role === 'admin') detail(linkedRequest);
    return () => detailRequest.current?.abort();
  }, [linkedRequest, account.identity, account.user?.role, detail]);
  useEffect(() => { if (detailState?.reveal) detailHeading.current?.focus(); }, [detailState]);
  const action = async (task, resultMessage = () => 'Saved') => {
    if (actionLock.current) return; actionLock.current = true; setBusy(true); setError('');
    try {
      const result = await task();
      if (!mounted.current) return;
      if (!result?.order?._id && (!result?.productId || typeof result.inStock !== 'boolean')) throw new Error('Admin operation was not acknowledged');
      if (result.order) { setSelected(old => old?._id === result.order._id ? result.order : old); }
      toast.info(resultMessage(result)); setRefresh(n => n + 1);
    } catch (failure) { if (mounted.current) { setError(errorMessage(failure)); toast.error(errorMessage(failure)); } }
    finally { actionLock.current = false; if (mounted.current) setBusy(false); }
  };
  const download = async (orderId, id) => {
    setError('');
    try {
      const data = await referenceAPI.get(orderId, id);
      if (!mounted.current) return;
      const href = URL.createObjectURL(data);
      const link = document.createElement('a'); link.href = href; link.download = 'design-reference.jpg'; link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (failure) {
      if (mounted.current) setError(failure.response?.status === 404 ? 'Reference image is unavailable or expired.' : errorMessage(failure));
    }
  };
  const filter = (key, value) => setFilters(old => ({ ...old, [key]: value, page: 1 }));
  if (account.user?.role !== 'admin') return null;
  const pagination = (tab === 'orders' ? data : products)?.pagination;
  const page = tab === 'orders' ? filters.page : productPage;
  const setPage = value => tab === 'orders' ? setFilters(old => ({ ...old, page: value })) : setProductPage(value);
  return <main id="main-content" className="gb-wrap gb-section gb-staff space-y-6">
    <header><h1 className="text-3xl font-bold">Order requests</h1><p>Requests are not paid sales. Pricing, shipping and prepayment are arranged outside the website.</p></header>
    <div className="flex flex-wrap gap-4"><button className={button} aria-pressed={tab === 'orders'} onClick={() => setTab('orders')}>Requests</button><button className={button} aria-pressed={tab === 'inventory'} onClick={() => { setTab('inventory'); detail(null); }}>Product availability</button><button className={button} onClick={() => { setRefresh(n => n + 1); if (detailState?.id) detail(detailState.id, false); }}>Refresh</button></div>
    {tab === 'orders' && data && <p>{data.automaticOwnerEmail ? 'Email alerts are configured for new requests.' : 'Automatic staff email is off. New requests still appear here.'}</p>}
    {tab === 'orders' && <form className="flex gap-3 flex-wrap" onSubmit={e => { e.preventDefault(); filter('search', searchDraft.trim()); }}>
      <label>Search reference, customer or phone<input maxLength={100} value={searchDraft} onChange={e => setSearchDraft(e.target.value)} className="block bg-gray-800 rounded p-2" /></label>
      <button className={button}>Search</button>
      <label>Request status<select aria-label="Request status" className="block bg-gray-800 p-2" value={filters.status} onChange={e => filter('status', e.target.value)}><option value="">All (including historical)</option>{Object.keys(transitions).map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Owner notification<select aria-label="Owner notification" className="block bg-gray-800 p-2" value={filters.notification} onChange={e => filter('notification', e.target.value)}><option value="">All</option><option value="attention">Needs attention / uncertain</option>{['unconfigured', 'pending', 'processing', 'failed', 'unknown', 'accepted', 'delivered'].map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Email alert status<select className="block bg-gray-800 p-2" value={filters.emailAlert} onChange={e => filter('emailAlert', e.target.value)}><option value="">All email alerts</option><option value="attention">Needs attention</option>{Object.entries(emailLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
    </form>}
    {error && <p role="alert" className="text-red-300">{error} <button onClick={() => setRefresh(n => n + 1)}>Retry loading</button></p>}
    {loading && <>
      {!detailState?.loading && <VinylLoading compact>{tab === 'orders' ? 'Loading order requests…' : 'Loading product availability…'}</VinylLoading>}
      <RecordSkeletons cardClass={panel} />
    </>}
    {!loading && !error && tab === 'orders' && !data?.orders.length && <p>No requests match these filters.</p>}
    {tab === 'orders' && data?.orders.map(order => <article className={panel} key={order._id}>
      <div className="flex justify-between gap-4 flex-wrap"><div><h2 className="font-bold">{order.orderNumber}</h2><p>{order.contact?.name || order.shippingAddress?.fullName || 'Historical contact not recorded'}</p><p>{new Date(order.createdAt).toLocaleString()}</p></div><button id={`staff-request-${order._id}`} className={button} onClick={() => detail(order._id)}>View request</button></div>
      <p>Request: {order.requestStatus || `Historical ${order.orderStatus || 'unknown'} (read only)`}</p><p>Notification: {order.notification?.status || 'not recorded (historical)'}</p>
      <p>Staff email: {emailLabels[order.ownerEmailStatus] || 'Not recorded'}</p>
      <p>{order.contractVersion === 2 ? `Indicative item total · ${totalsLabel(order.pricing)}. Shipping and final price to be confirmed.` : 'Historical request'}</p>
    </article>)}
    {tab === 'inventory' && !loading && !error && !products?.products.length && <p>No products found.</p>}
    {tab === 'inventory' && products?.products.map(product => <article className={panel} key={product._id}><h2>{product.name}</h2><p>{product.isActive === false ? 'Disabled' : product.upcoming ? 'Upcoming' : product.inStock ? 'Accepting requests' : 'Unavailable'} · {itemPrice(product)}</p>
      <button className={button} disabled={busy || product.isActive === false || product.upcoming} onClick={() => action(() => productAPI.setAvailability(product._id, !product.inStock))}>{product.inStock ? 'Set unavailable' : 'Allow requests'}</button>
      {(product.isActive === false || product.upcoming) && <p>Disabled/upcoming products remain nonorderable; this control cannot activate them.</p>}
    </article>)}
    {pagination && <div className="flex gap-4 items-center"><button className={button} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button><p>Page {page} of {Math.max(1, pagination.totalPages)} · {pagination.totalOrders ?? pagination.totalProducts} records</p><button className={button} disabled={loading || page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button></div>}
    {detailState?.loading && <section className={panel}><VinylLoading compact>Loading request details…</VinylLoading><RecordSkeletons cardClass="gb-account-request" count={1} /></section>}
    {detailState?.error && <p role="alert" className="text-red-300">{detailState.error} <button type="button" className="underline" onClick={() => detail(detailState.id)}>Retry request details</button></p>}
    {selected && <article className={`${panel} space-y-4`} aria-label="Request details"><div className="flex justify-between gap-3"><h2 ref={detailHeading} tabIndex={-1} className="text-xl font-bold gb-staff-detail-heading">Request details — {selected.orderNumber}</h2><button className="gb-text-link" onClick={() => { detail(null); document.getElementById(`staff-request-${selected._id}`)?.focus(); }}>Close details</button></div>
      <p>Customer: {selected.contact?.name || selected.shippingAddress?.fullName}</p><p>Phone: {selected.contactPhone || selected.shippingAddress?.phone || 'Not recorded'}</p><p>Preferred contact: {selected.contact?.preferredMethod || 'Not recorded'}</p>
      {selected.contactPhone && <div className="flex gap-4 flex-wrap"><a href={`tel:${selected.contactPhone}`} className="underline">Call customer</a><a href={`https://wa.me/${selected.contactPhone.slice(1)}`} target="_blank" rel="noopener noreferrer" className="underline">Open customer WhatsApp composer</a></div>}
      <p>Delivery: {selected.contractVersion === 2 ? Object.values(selected.delivery || {}).filter(Boolean).join(', ') || 'To be discussed' : 'Historical delivery details retained'}</p><p>Shipping: to be confirmed directly.</p>
      <p>Final quotation and shipping are confirmed outside the site.</p>
      {selected.items.some(item => item.deliveryRule === 'kolkata') && <p>Contains a Kolkata-only poster. Confirm that the delivery address is in Kolkata before confirming the request.</p>}
      {selected.items.map((item, i) => <div key={i} className="border-t border-gray-700 pt-3"><p className="font-bold">{item.name} × {item.quantity}</p>
        {item.designName && <p>Source design · {item.designName}</p>}<p>{optionLabel(item.options) || item.size}</p>{item.material && <p>{item.material}</p>}
        <p>{itemPrice(item)}</p>{item.mode === 'custom' || item.customization ? <><p>Customization review · {item.customization || 'See supplied details'}</p>{item.printText && <p>Text to print · {item.printText}</p>}{item.preferredColor && <p>Preferred colour · {item.preferredColor}</p>}</> : <p>Original design request</p>}
        {item.references?.map((id, index) => <button className="underline mr-3" key={id} onClick={() => download(selected._id, id)}>Download reference {index + 1} for item {i + 1}</button>)}
      </div>)}
      <p>Additional notes: {selected.specialInstructions || 'None'}</p>
      <p>Request status: {selected.requestStatus || `Historical: ${selected.orderStatus}`}</p>
      <div className="flex gap-3 flex-wrap">{(transitions[selected.requestStatus] || []).map(status => <button key={status} className={button} disabled={busy} onClick={() => action(() => orderAPI.updateStatus(selected._id, status, selected.requestStatus))}>Set {status}</button>)}</div>
      <p>Staff email: {emailLabels[selected.ownerEmailStatus] || 'Not recorded'}. {selected.ownerEmailStatus === 'accepted' && 'Inbox delivery is unverified.'}</p>
      <p>{notificationLabel(selected.notification?.status)}</p><p>Notification attempts: {selected.notification?.attempts || 0}</p>
      {selected.notification?.nextAttemptAt && <p>Next retry eligible after: {new Date(selected.notification.nextAttemptAt).toLocaleString()}. The server enforces the retry window.</p>}
      {selected.contractVersion === 2 && ['pending', 'unconfigured', 'processing', 'failed'].includes(selected.notification?.status) && <button className={button} disabled={busy || data?.automaticWhatsApp === false || (selected.notification?.status === 'failed' && !selected.notification.retryable)} onClick={() => action(() => orderAPI.retryNotification(selected._id), result => notificationLabel(result.order?.notification?.status))}>{data?.automaticWhatsApp === false ? 'Automatic sending unconfigured' : 'Retry eligible notification / check interrupted attempt'}</button>}
      {selected.notification?.status === 'unknown' && <p>Do not blindly retry: reconcile the provider outcome first, or contact the customer manually.</p>}
      {manual && <a className="block underline" href={manual} target="_blank" rel="noopener noreferrer">Open owner WhatsApp composer manually (delivery not verified)</a>}
      <h3>Request audit history</h3>{selected.statusHistory?.map((event, i) => <p key={i}>{event.status} · {new Date(event.timestamp).toLocaleString()} · {event.actor || 'Historical actor not recorded'} {event.note}</p>)}
      <h3>Notification history</h3>{selected.notification?.history?.map((event, i) => <p key={i}>{event.status} · {new Date(event.timestamp).toLocaleString()} · {event.actor} · {event.code}</p>)}
    </article>}
  </main>;
}
