import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, ImageOff, RefreshCw } from 'lucide-react';
import { useAccount } from '../context/AccountContext';
import { orderAPI, productAPI, referenceAPI, errorMessage } from '../services/api';
import { adminProductAvailability, canCustomize, catalogTitle, choicePrice, itemPrice, totalsLabel } from '../services/catalogDisplay';
import { customRequestOnly } from '../../shared/requestPricing';
import { notificationLabel } from './OrderConfirmationPage';
import { toast } from 'react-toastify';
import { VinylLoading } from './GrooveBug';
import { RecordSkeletons } from './LoadingSkeletons';
import CatalogPhoto from './CatalogPhoto';
import AdminRequestDetails, { StaffDate, RequestStatus, requestLabels, notificationLabels, emailLabels } from './AdminRequestDetails';
import { catalogTypes } from '../../shared/catalogTypes';
const panel = 'gb-staff-panel';
const button = 'gb-button gb-outline';
const defaultFilters = { search: '', status: '', notification: '', emailAlert: '', page: 1 };
const defaultProductFilters = { search: '', category: '', availability: '', page: 1 };
const productCategories = [...new Set(Object.values(catalogTypes).map(([category]) => category))].sort();
const productStatuses = { available: 'Accepting requests', unavailable: 'Unavailable', upcoming: 'Upcoming', disabled: 'Disabled' };

function ProductThumbnail({ src, alt }) {
  const [broken, setBroken] = useState(false);
  return <div className="gb-staff-product-photo">
    {src && !broken
      ? <CatalogPhoto src={src} sizes="(max-width: 480px) 64px, 88px" alt={alt} loading="lazy" decoding="async" onError={() => setBroken(true)} />
      : <span><ImageOff size={20} aria-hidden="true" />No photo</span>}
  </div>;
}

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
  const [filters, setFilters] = useState(defaultFilters);
  const [productSearchDraft, setProductSearchDraft] = useState('');
  const [productFilters, setProductFilters] = useState(defaultProductFilters);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null); const [manual, setManual] = useState(null);
  const [detailState, setDetailState] = useState(null);
  const [detailFeedback, setDetailFeedback] = useState(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0); const actionLock = useRef(false); const mounted = useRef(false); const detailRequest = useRef(null);
  const detailDialog = useRef(null);
  const detailHeading = useRef(null);
  const isOrders = tab === 'orders';
  const viewKey = JSON.stringify([tab, isOrders ? filters : productFilters]);
  const currentResult = result?.key === viewKey ? result.value : null;
  const data = isOrders ? currentResult : null;
  const products = isOrders ? null : currentResult;
  const supportsEmailAlertFilter = result?.value.supportsEmailAlertFilter === true;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => toast.dismiss('staff-availability'), []);
  useEffect(() => {
    const controller = new AbortController(); setError(''); setLoading(true);
    if (account.user?.role !== 'admin') return () => controller.abort();
    const request = tab === 'orders' ? orderAPI.getAll({ ...filters, limit: 20 }, controller.signal) : productAPI.getAllAdmin({ ...productFilters, limit: 20 }, controller.signal);
    request.then(value => {
      if (controller.signal.aborted) return;
      const lastPage = Math.max(1, value.pagination?.totalPages || 0);
      if (tab === 'inventory' && productFilters.page > lastPage) {
        setProductFilters(current => current === productFilters ? { ...current, page: lastPage } : current);
        return;
      }
      setResult({ key: viewKey, value });
    })
      .catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [account.identity, account.user?.role, tab, filters, productFilters, refresh, viewKey]);
  const detail = useCallback(async (id, fromList = false) => {
    detailRequest.current?.abort();
    setSelected(null); setManual(null); setDetailFeedback(null); setDetailState(id ? { id, loading: true, fromList } : null);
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
  const showFeedback = (feedback, orderId) => {
    if (orderId) {
      setDetailFeedback(feedback ? { ...feedback, orderId } : null);
      return;
    }
    const content = <div className="gb-toast-copy"><strong>{feedback.title}</strong>{feedback.message && <p>{feedback.message}</p>}</div>;
    const options = { type: feedback.tone, role: feedback.tone === 'error' ? 'alert' : 'status', autoClose: 5500 };
    if (toast.isActive('staff-availability')) toast.update('staff-availability', { ...options, render: content });
    else toast(content, { ...options, toastId: 'staff-availability' });
  };
  const action = async (task, describe, failureTitle, orderId) => {
    if (actionLock.current) return false;
    actionLock.current = true; setBusy(true);
    if (orderId) showFeedback(null, orderId);
    try {
      const value = await task();
      if (!mounted.current) return false;
      const feedback = describe(value);
      if (value.order) setSelected(old => old?._id === value.order._id ? value.order : old);
      if (value.productId) setResult(old => old?.value.products ? { ...old, value: { ...old.value, products: old.value.products.map(product => product._id === value.productId ? { ...product, inStock: value.inStock } : product) } } : old);
      showFeedback(feedback, orderId);
      setRefresh(n => n + 1);
      return true;
    } catch (failure) {
      if (mounted.current) showFeedback({ tone: 'error', title: failureTitle, message: errorMessage(failure) }, orderId);
      return false;
    }
    finally { actionLock.current = false; if (mounted.current) setBusy(false); }
  };
  const download = async (orderId, id) => {
    showFeedback(null, orderId);
    try {
      const data = await referenceAPI.get(orderId, id);
      if (!mounted.current) return;
      const href = URL.createObjectURL(data);
      const link = document.createElement('a'); link.href = href; link.download = 'design-reference.jpg'; link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (failure) {
      if (mounted.current) showFeedback({ tone: 'error', title: 'Reference download failed', message: failure.response?.status === 404 ? 'The reference is unavailable or expired.' : errorMessage(failure) }, orderId);
    }
  };
  const filter = (key, value) => setFilters(old => ({ ...old, [key]: value, page: 1 }));
  const filterProducts = (key, value) => setProductFilters(old => ({ ...old, [key]: value, page: 1 }));
  if (account.user?.role !== 'admin') return null;
  const pagination = (tab === 'orders' ? data : products)?.pagination;
  const page = tab === 'orders' ? filters.page : productFilters.page;
  const setPage = value => (isOrders ? setFilters : setProductFilters)(old => ({ ...old, page: value }));
  const resultCount = isOrders ? pagination?.totalOrders : pagination?.totalProducts;
  const filtered = Boolean(filters.search || filters.status || filters.notification || filters.emailAlert);
  const productsFiltered = Boolean(productFilters.search || productFilters.category || productFilters.availability);
  const clearFilters = () => {
    setSearchDraft('');
    setFilters(defaultFilters);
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
      <button className={button} onClick={reload} disabled={loading || busy}><RefreshCw size={16} aria-hidden="true" />{loading && currentResult ? 'Refreshing…' : 'Refresh'}</button>
    </header>
    <div className="gb-staff-tabs" role="group" aria-label="Dashboard view">
      <button className={button} aria-pressed={isOrders} onClick={() => setTab('orders')}>Requests</button>
      <button className={button} aria-pressed={!isOrders} onClick={() => { setTab('inventory'); detail(null); }}>Product availability</button>
    </div>
    {isOrders && data && <p className="gb-staff-notice">
      {data.automaticWhatsApp === false && <>{data.whatsAppSetupRequired ? 'WhatsApp alerts need server configuration.' : 'Automatic WhatsApp alerts are off.'}{' '}</>}
      {data.automaticOwnerEmail ? <strong>Email alerts are configured for new requests.</strong> : <>Email alerts are off. New requests still appear here.</>}
    </p>}
    {isOrders && <form className={supportsEmailAlertFilter ? 'gb-staff-filters gb-staff-filters-email' : 'gb-staff-filters'} onSubmit={e => { e.preventDefault(); filter('search', searchDraft.trim()); }}>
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
        <label htmlFor="staff-owner-notification">WhatsApp alert status</label>
        <select id="staff-owner-notification" value={filters.notification} onChange={e => filter('notification', e.target.value)}>
          <option value="">All notifications</option><option value="attention">Needs attention / uncertain</option>
          {Object.entries(notificationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {supportsEmailAlertFilter && <div className="gb-staff-field">
        <label htmlFor="staff-email-alert">Email alert status</label>
        <select id="staff-email-alert" value={filters.emailAlert} onChange={e => filter('emailAlert', e.target.value)}>
          <option value="">All email alerts</option><option value="attention">Needs attention</option>
          {Object.entries(emailLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>}
      {filtered && <button type="button" className="gb-text-link gb-staff-clear" onClick={clearFilters}>Clear filters</button>}
    </form>}
    {!isOrders && <form className="gb-staff-filters" aria-label="Find products" onSubmit={event => { event.preventDefault(); filterProducts('search', productSearchDraft.trim()); }}>
      <div className="gb-staff-search">
        <label htmlFor="staff-product-search">Search products</label>
        <div>
          <input id="staff-product-search" type="search" maxLength={100} placeholder="Name, design or catalog key" value={productSearchDraft} onChange={event => {
            setProductSearchDraft(event.target.value);
            if (!event.target.value.trim() && productFilters.search) filterProducts('search', '');
          }} />
          <button className="gb-button">Search</button>
        </div>
      </div>
      <div className="gb-staff-field">
        <label htmlFor="staff-product-category">Category</label>
        <select id="staff-product-category" value={productFilters.category} onChange={event => filterProducts('category', event.target.value)}>
          <option value="">All categories</option>
          {productCategories.map(category => <option key={category}>{category}</option>)}
        </select>
      </div>
      <div className="gb-staff-field">
        <label htmlFor="staff-product-availability">Availability</label>
        <select id="staff-product-availability" value={productFilters.availability} onChange={event => filterProducts('availability', event.target.value)}>
          <option value="">All availability</option>
          {Object.entries(productStatuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </div>
      {productsFiltered && <button type="button" className="gb-text-link gb-staff-clear" onClick={() => {
        setProductSearchDraft('');
        setProductFilters(defaultProductFilters);
      }}>Clear filters</button>}
    </form>}
    {error && !detailOpen && <div className="gb-staff-notice" role="alert"><p>{error}</p><button className="gb-text-link" onClick={reload}>Reload dashboard</button></div>}
    {isOrders && detailState?.loading && !detailState.fromList && <VinylLoading compact>Loading request details…</VinylLoading>}
    {isOrders && detailState?.error && <div className="gb-staff-notice" role="alert"><p>{detailState.error}</p><button type="button" className="gb-text-link" onClick={() => detail(detailState.id, detailState.fromList)}>Retry request details</button><button type="button" className="gb-text-link" onClick={() => detail(null)}>Dismiss</button></div>}
    <dialog className="gb-staff-sheet" ref={detailDialog} aria-labelledby="staff-request-heading" onClose={restoreDetailFocus}>
      {selected && <AdminRequestDetails key={selected._id} order={selected} viewer={account.identity} headingRef={detailHeading}
        close={() => detailDialog.current?.close()} busy={busy} manual={manual}
        feedback={detailFeedback?.orderId === selected._id ? detailFeedback : null}
        onFeedback={feedback => showFeedback(feedback, selected._id)}
        download={id => download(selected._id, id)}
        saveStatus={(status, note) => action(() => orderAPI.updateStatus(selected._id, status, selected.requestStatus, note), value => {
          if (value.order?._id !== selected._id || value.order.requestStatus !== status) throw new Error('Status update was not acknowledged');
          return { tone: 'success', title: `Request marked ${status}` };
        }, 'Couldn’t update request status', selected._id)}
        retryWhatsApp={selected.contractVersion === 2 && data?.automaticWhatsApp === true &&
          ['unconfigured', 'pending', 'processing', 'failed'].includes(selected.notification?.status) ? () =>
            action(() => orderAPI.retryNotification(selected._id), value => {
              if (value.order?._id !== selected._id || !value.order.notification?.status) throw new Error('Alert outcome was not acknowledged');
              const status = value.order.notification.status;
              const tone = status === 'failed' ? 'error' : status === 'unknown' ? 'warning' : status === 'delivered' ? 'success' : 'info';
              return { tone, title: 'WhatsApp alert', message: notificationLabel(status) };
            }, 'Couldn’t check or send WhatsApp alert', selected._id) : null}
      />}
    </dialog>
    {loading && !currentResult && <section aria-busy="true">
      {!detailState?.loading && <VinylLoading compact>{isOrders ? 'Loading order requests…' : 'Loading product availability…'}</VinylLoading>}
      <RecordSkeletons cardClass={panel} />
    </section>}
    {pagination && <p className="gb-staff-count" role="status">{resultCount} {isOrders ? 'matching request' : 'product'}{resultCount === 1 ? '' : 's'}</p>}
    {!loading && !error && isOrders && data?.orders.length === 0 && <p className={panel}>{filtered ? 'No requests match these filters.' : 'No order requests yet.'}</p>}
    {isOrders && data?.orders.map(order => <article className={panel + ' gb-staff-row gb-staff-request'} key={order._id}>
      <div>
        <h2>{order.contact?.name || order.shippingAddress?.fullName || 'Contact not recorded'}</h2>
        <p className="gb-staff-reference">{order.orderNumber}</p>
        <p className="gb-muted">Received <StaffDate value={order.createdAt} /></p>
        {order.items?.length > 0 && <p className="gb-staff-item-preview"><strong>{catalogTitle(order.items[0], true)}</strong> × {order.items[0].quantity}{order.items.length > 1 && <span className="gb-muted"> · +{order.items.length - 1} more</span>}</p>}
      </div>
      <div className="gb-staff-request-meta">
        <dl className="gb-staff-statuses">
          <div><dt>Request</dt><dd><RequestStatus order={order} /></dd></div>
          <div><dt>WhatsApp alert</dt><dd className="gb-staff-status" data-status={order.notification?.status}>{notificationLabels[order.notification?.status] || 'Not recorded'}</dd></div>
          {order.ownerEmailStatus && <div><dt>Owner email</dt><dd className="gb-staff-status" data-status={order.ownerEmailStatus}>{emailLabels[order.ownerEmailStatus]}</dd></div>}
        </dl>
        {order.contractVersion === 2 && <p><span className="gb-muted">Estimated item subtotal</span> · {totalsLabel(order.pricing)}</p>}
      </div>
      <button id={'staff-request-' + order._id} className={button} aria-haspopup="dialog"
        aria-disabled={detailState?.loading && detailState.id === order._id ? true : undefined}
        onClick={() => { if (!detailState?.loading || detailState.id !== order._id) detail(order._id, true); }}>
        {detailState?.loading && detailState.id === order._id ? 'Opening request…' : 'View request'}<ChevronRight size={16} aria-hidden="true" />
      </button>
    </article>)}
    {!isOrders && !loading && !error && products?.products.length === 0 && <p className={panel}>{productsFiltered ? 'No products match these filters.' : 'No products found.'}</p>}
    {!isOrders && products?.products.map(product => {
      const locked = product.isActive === false || product.upcoming;
      const availability = adminProductAvailability(product);
      const customOnly = customRequestOnly(product) && canCustomize(product);
      const stockOnlyToggle = canCustomize({ ...product, inStock: false });
      const name = catalogTitle(product, true);
      const changeAvailability = () => action(() => productAPI.setAvailability(product._id, !product.inStock), value => {
        if (value.productId !== product._id || value.inStock !== !product.inStock) throw new Error('Availability update was not acknowledged');
        if (stockOnlyToggle) return { tone: 'success', title: value.inStock ? 'Marked in stock' : 'Marked out of stock',
          message: value.inStock ? name : `${name} still accepts custom requests.` };
        return { tone: 'success', title: value.inStock ? 'Requests reopened' : 'Requests paused', message: `${name} ${value.inStock ? 'is accepting new requests.' : 'now appears as out of stock.'}` };
      }, `Couldn’t update availability for ${name}`);
      return <article className={panel + ' gb-staff-row gb-staff-product'} key={product._id}>
        <ProductThumbnail key={product.image} src={product.image} alt={product.imageAlt || name} />
        <div>
          <h2>{name}</h2>
          <p className="gb-staff-status" data-status={locked ? undefined : product.inStock ? 'available' : 'paused'}>{customOnly ? 'Custom requests only' : productStatuses[availability]}</p>
          <p className="gb-muted">{[product.category, itemPrice(choicePrice(product, undefined, customOnly))].filter(Boolean).join(' · ')}</p>
        </div>
        {!locked && <button className={button} disabled={busy} onClick={changeAvailability}>{stockOnlyToggle
          ? product.inStock ? 'Mark out of stock' : 'Mark in stock' : product.inStock ? 'Set unavailable' : 'Allow requests'}</button>}
      </article>;
    })}
    {pagination?.totalPages > 1 && <nav className="gb-staff-pagination" aria-label="Pagination">
      <button className={button} disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {pagination.totalPages}</span>
      <button className={button} disabled={loading || page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </main>;
}
