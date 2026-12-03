import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAccount } from '../context/AccountContext';
import { orderAPI, productAPI, referenceAPI, errorMessage } from '../services/api';
import { catalogTitle, itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import { notificationLabel } from './OrderConfirmationPage';
import { toast } from 'react-toastify';
import { VinylLoading } from './GrooveBug';
import { RecordSkeletons } from './LoadingSkeletons';
const transitions = { submitted: ['contacted', 'declined', 'cancelled'], contacted: ['confirmed', 'declined', 'cancelled'], confirmed: ['cancelled'], declined: [], cancelled: [] };
const panel = 'gb-staff-panel';
const button = 'gb-button gb-outline';
const requestLabels = { submitted: 'Submitted', contacted: 'Contacted', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled' };
const notificationLabels = { unconfigured: 'Automatic sending off', pending: 'Pending', processing: 'Checking outcome', failed: 'Failed', unknown: 'Outcome uncertain', accepted: 'Accepted by provider', delivered: 'Delivered' };
const contactLabels = { whatsapp: 'WhatsApp', phone: 'Phone', email: 'Email' };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const formatDate = value => value && Number.isFinite(new Date(value).getTime()) ? dateTime.format(new Date(value)) : 'Date unavailable';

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
  const [filters, setFilters] = useState({ search: '', status: '', notification: '', page: 1 });
  const [productPage, setProductPage] = useState(1);
  const [data, setData] = useState(null); const [products, setProducts] = useState(null);
  const [selected, setSelected] = useState(null); const [manual, setManual] = useState(null);
  const [detailState, setDetailState] = useState(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0); const actionLock = useRef(false); const mounted = useRef(false); const detailRequest = useRef(null);
  const detailDialog = useRef(null);
  const detailHeading = useRef(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController(); setData(null); setProducts(null); setError(''); setLoading(true);
    if (account.user?.role !== 'admin') return () => controller.abort();
    const request = tab === 'orders' ? orderAPI.getAll({ ...filters, limit: 20 }, controller.signal) : productAPI.getAllAdmin({ page: productPage, limit: 20 }, controller.signal);
    request.then(value => { if (!controller.signal.aborted) (tab === 'orders' ? setData : setProducts)(value); })
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [account.identity, account.user?.role, tab, filters, productPage, refresh]);
  const detail = useCallback(async (id, fromList = false) => {
    detailRequest.current?.abort();
    setSelected(null); setManual(null); setDetailState(id ? { id, loading: true, fromList } : null);
    if (!id) return;
    const controller = new AbortController(); detailRequest.current = controller;
    try {
      const value = await orderAPI.getById(id, null, controller.signal);
      if (!controller.signal.aborted) {
        if (value?.order?._id !== id) throw new Error('Unexpected request record');
        setSelected(value.order); setManual(value.manualWhatsAppUrl); setDetailState({ id, fromList });
      }
    } catch (failure) {
      if (!controller.signal.aborted) setDetailState({ id, fromList, error: errorMessage(failure) });
    }
  }, []);
  const linkedRequest = query.get('request');
  useEffect(() => {
    if (account.user?.role === 'admin') detail(linkedRequest);
    return () => detailRequest.current?.abort();
  }, [linkedRequest, account.identity, account.user?.role, detail]);
  const detailOpen = !!selected && detailState?.id === selected._id;
  useLayoutEffect(() => {
    const dialog = detailDialog.current;
    if (detailOpen && dialog && !dialog.open) {
      dialog.showModal();
      detailHeading.current?.focus({ preventScroll: true });
    } else if (!detailOpen && dialog?.open) dialog.close();
  }, [detailOpen]);
  const restoreDetailFocus = () => {
    if (detailDialog.current?.open) return;
    setDetailState(current => current?.id === selected?._id ? null : current);
    (document.getElementById('staff-request-' + selected?._id) || document.getElementById('staff-search'))?.focus({ preventScroll: true });
  };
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
  const isOrders = tab === 'orders';
  const resultCount = isOrders ? pagination?.totalOrders : pagination?.totalProducts;
  const filtered = Boolean(filters.search || filters.status || filters.notification);
  const clearFilters = () => {
    setSearchDraft('');
    setFilters({ search: '', status: '', notification: '', page: 1 });
  };
  const reload = () => {
    setRefresh(n => n + 1);
    if (detailState?.id) detail(detailState.id, detailState.fromList);
  };
  return <main id="main-content" className="gb-wrap gb-section gb-staff">
    <header className="gb-staff-header">
      <div>
        <h1>{isOrders ? 'Order requests' : 'Product availability'}</h1>
        <p>{isOrders ? 'Review incoming requests and follow up with customers to confirm pricing, shipping and prepayment.' : 'Control which products and sizes can accept new requests.'}</p>
      </div>
      <button className={button} onClick={reload} disabled={loading || busy}>Refresh</button>
    </header>
    <div className="gb-staff-tabs" role="group" aria-label="Dashboard view">
      <button className={button} aria-pressed={isOrders} onClick={() => setTab('orders')}>Requests</button>
      <button className={button} aria-pressed={!isOrders} onClick={() => { setTab('inventory'); detail(null); }}>Product availability</button>
    </div>
    {isOrders && data?.automaticWhatsApp === false && <p className="gb-staff-notice"><strong>{data.whatsAppSetupRequired ? 'WhatsApp alerts need server configuration.' : 'Automatic WhatsApp alerts are off.'}</strong> New requests still appear here.</p>}
    {isOrders && <form className="gb-staff-filters" onSubmit={e => { e.preventDefault(); filter('search', searchDraft.trim()); }}>
      <div className="gb-staff-search">
        <label htmlFor="staff-search">Search reference, customer or phone</label>
        <div>
          <input id="staff-search" maxLength={100} value={searchDraft} onChange={e => setSearchDraft(e.target.value)} />
          <button className="gb-button">Search</button>
        </div>
      </div>
      <div className="gb-staff-field">
        <label htmlFor="staff-request-status">Request status</label>
        <select id="staff-request-status" value={filters.status} onChange={e => filter('status', e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(requestLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="gb-staff-field">
        <label htmlFor="staff-owner-notification">Owner notification</label>
        <select id="staff-owner-notification" value={filters.notification} onChange={e => filter('notification', e.target.value)}>
          <option value="">All notifications</option><option value="attention">Needs attention / uncertain</option>
          {Object.entries(notificationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {filtered && <button type="button" className="gb-text-link" onClick={clearFilters}>Clear filters</button>}
    </form>}
    {error && !detailOpen && <div className="gb-staff-notice" role="alert"><p>{error}</p><button className="gb-text-link" onClick={reload}>Reload dashboard</button></div>}
    {isOrders && detailState?.loading && !detailState.fromList && <VinylLoading compact>Loading request details…</VinylLoading>}
    {isOrders && detailState?.error && <div className="gb-staff-notice" role="alert"><p>{detailState.error}</p><button type="button" className="gb-text-link" onClick={() => detail(detailState.id, detailState.fromList)}>Retry request details</button><button type="button" className="gb-text-link" onClick={() => detail(null)}>Dismiss</button></div>}
    <dialog className="gb-staff-sheet" ref={detailDialog} aria-labelledby="staff-request-heading" onClose={restoreDetailFocus}>
    {selected && <article className="gb-staff-detail" aria-label="Request details">
      <header className="gb-staff-row">
        <div>
          <h2 ref={detailHeading} tabIndex={-1} id="staff-request-heading" className="gb-staff-detail-heading">Request details</h2>
          <p className="gb-staff-reference">{selected.orderNumber}</p>
        </div>
        <button className={button} onClick={() => detailDialog.current?.close()}>Close details</button>
      </header>
      {error && detailOpen && <p className="gb-staff-notice" role="alert">{error}</p>}
      <div className="gb-staff-detail-grid">
        <section>
          <h3>Customer and delivery</h3>
          <p>Customer: {selected.contact?.name || selected.shippingAddress?.fullName || 'Name not recorded'}</p>
          <p>Phone: {selected.contactPhone || selected.shippingAddress?.phone || 'Not recorded'}</p>
          <p>Preferred contact: {contactLabels[selected.contact?.preferredMethod] || selected.contact?.preferredMethod || 'Not recorded'}</p>
          <p>Delivery: {selected.contractVersion === 2 ? Object.values(selected.delivery || {}).filter(Boolean).join(', ') || 'To be discussed' : 'Historical delivery details retained'}</p>
          {selected.items.some(item => item.deliveryRule === 'kolkata') && <p className="gb-staff-notice">Verify the Kolkata delivery address before confirming this request.</p>}
          {selected.contactPhone && <div className="gb-staff-actions">
            <a href={'tel:' + selected.contactPhone} className="gb-text-link">Call customer</a>
            <a href={'https://wa.me/' + selected.contactPhone.slice(1)} target="_blank" rel="noopener noreferrer" className="gb-text-link">Message customer on WhatsApp</a>
          </div>}
        </section>
        <section>
          <h3>Request status</h3>
          <p>Request status: {selected.requestStatus || 'Historical: ' + (selected.orderStatus || 'Unknown')}</p>
          {!selected.requestStatus && <p className="gb-muted">Historical requests are read-only.</p>}
          <div className="gb-staff-actions">{(transitions[selected.requestStatus] || []).map(status => <button key={status} className={button} disabled={busy} onClick={() => action(() => orderAPI.updateStatus(selected._id, status, selected.requestStatus), () => 'Request marked ' + status + '.')}>Set {status}</button>)}</div>
        </section>
      </div>
      <section>
        <h3>Items and pricing</h3>
        {selected.items.map((item, i) => <div key={i} className="gb-staff-item">
          <p><strong>{catalogTitle(item, true)} × {item.quantity}</strong></p>
          {item.designName && <p>Source design · {catalogTitle(item)}</p>}
          <p>{optionLabel(item.options) || item.size}</p>{item.material && <p>{item.material}</p>}
          <p>{itemPrice(item)}</p>
          {item.mode === 'custom' || item.customization ? <><p>Customization · {item.customization || 'See supplied details'}</p>{item.printText && <p>Text to print · {item.printText}</p>}{item.preferredColor && <p>Preferred colour · {item.preferredColor}</p>}</> : <p>Original design request</p>}
          {item.references?.map((id, index) => <button className="gb-text-link" key={id} onClick={() => download(selected._id, id)}>Download reference {index + 1} for item {i + 1}</button>)}
        </div>)}
        {selected.specialInstructions && <p>Additional notes: {selected.specialInstructions}</p>}
        {selected.contractVersion === 2 && <p><strong>Estimated item subtotal</strong> · {totalsLabel(selected.pricing)}</p>}
        <p className="gb-muted">Confirm the final price and shipping charges with the customer.</p>
      </section>
      <section>
        <h3>Owner notification</h3>
        <p>{notificationLabel(selected.notification?.status)}</p>
        <p className="gb-muted">Notification attempts: {selected.notification?.attempts || 0}</p>
        {selected.notification?.nextAttemptAt && <p>Next eligible retry: {formatDate(selected.notification.nextAttemptAt)}</p>}
        <div className="gb-staff-actions">
          {selected.contractVersion === 2 && data?.automaticWhatsApp === true && ['unconfigured', 'pending', 'processing', 'failed'].includes(selected.notification?.status) && <button className={button} disabled={busy || (selected.notification.status === 'failed' && !selected.notification.retryable)} onClick={() => action(() => orderAPI.retryNotification(selected._id), result => notificationLabel(result.order?.notification?.status))}>{selected.notification.status === 'processing' ? 'Check interrupted attempt' : selected.notification.status === 'failed' ? 'Retry eligible notification' : 'Send WhatsApp alert'}</button>}
          {manual && <a className="gb-text-link" href={manual} target="_blank" rel="noopener noreferrer">Open owner WhatsApp composer manually</a>}
        </div>
        {selected.notification?.status === 'unknown' && <p className="gb-muted">Check the provider outcome before attempting another send.</p>}
      </section>
      <details className="gb-staff-history">
        <summary>Request and notification history</summary>
        <div>
          <h3>Request audit history</h3>
          {selected.statusHistory?.length ? <ul>{selected.statusHistory.map((event, i) => <li key={i}>{requestLabels[event.status] || event.status} · {formatDate(event.timestamp)} · {event.actor || 'Actor not recorded'} {event.note}</li>)}</ul> : <p>No request history recorded.</p>}
          <h3>Notification history</h3>
          {selected.notification?.history?.length ? <ul>{selected.notification.history.map((event, i) => <li key={i}>{notificationLabels[event.status] || event.status} · {formatDate(event.timestamp)} · {event.actor} · {event.code}</li>)}</ul> : <p>No notification history recorded.</p>}
        </div>
      </details>
    </article>}
    </dialog>
    {loading && <section aria-busy="true">
      {!detailState?.loading && <VinylLoading compact>{isOrders ? 'Loading order requests…' : 'Loading product availability…'}</VinylLoading>}
      <RecordSkeletons cardClass={panel} />
    </section>}
    {!loading && pagination && <p className="gb-staff-count" role="status">{resultCount} {isOrders ? 'matching request' : 'product'}{resultCount === 1 ? '' : 's'}</p>}
    {!loading && !error && isOrders && !data?.orders.length && <p className={panel}>{filtered ? 'No requests match these filters.' : 'No order requests yet.'}</p>}
    {isOrders && data?.orders.map(order => <article className={panel + ' gb-staff-row'} key={order._id}>
      <div>
        <h2>{order.contact?.name || order.shippingAddress?.fullName || 'Contact not recorded'}</h2>
        <p className="gb-staff-reference">{order.orderNumber}</p>
        <p className="gb-muted">{formatDate(order.createdAt)}</p>
        <dl className="gb-staff-statuses">
          <div><dt>Request</dt><dd className="gb-staff-status">{requestLabels[order.requestStatus] || 'Historical · ' + (order.orderStatus || 'Unknown')}</dd></div>
          <div><dt>Owner notification</dt><dd className="gb-staff-status" data-status={order.notification?.status}>{notificationLabels[order.notification?.status] || 'Not recorded'}</dd></div>
        </dl>
        {order.contractVersion === 2 && <p className="gb-muted">Estimated item subtotal · {totalsLabel(order.pricing)}</p>}
      </div>
      <button id={'staff-request-' + order._id} className={button} aria-haspopup="dialog"
        aria-disabled={detailState?.loading && detailState.id === order._id ? true : undefined}
        onClick={() => { if (!detailState?.loading || detailState.id !== order._id) detail(order._id, true); }}>
        {detailState?.loading && detailState.id === order._id ? 'Opening request…' : 'View request'}<ChevronRight size={16} aria-hidden="true" />
      </button>
    </article>)}
    {!isOrders && !loading && !error && !products?.products.length && <p className={panel}>No products found.</p>}
    {!isOrders && products?.products.map(product => {
      const locked = product.isActive === false || product.upcoming;
      const availability = product.isActive === false ? 'Disabled' : product.upcoming ? 'Upcoming' : product.inStock ? 'Accepting requests' : 'Unavailable';
      return <article className={panel + ' gb-staff-row'} key={product._id}>
        <div>
          <h2>{catalogTitle(product, true)}</h2>
          <p className="gb-staff-status">{availability}</p>
          <p className="gb-muted">{itemPrice(product)}</p>
        </div>
        {!locked && <button className={button} disabled={busy} onClick={() => action(() => productAPI.setAvailability(product._id, !product.inStock), result => result.inStock ? 'Product is accepting requests.' : 'Product is unavailable.')}>{product.inStock ? 'Set unavailable' : 'Allow requests'}</button>}
      </article>;
    })}
    {pagination?.totalPages > 1 && <nav className="gb-staff-pagination" aria-label="Pagination">
      <button className={button} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {pagination.totalPages}</span>
      <button className={button} disabled={loading || page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </main>;
}
