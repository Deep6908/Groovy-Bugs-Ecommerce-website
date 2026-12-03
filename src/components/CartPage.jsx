import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useAccount } from '../context/AccountContext';
import { catalogTitle, itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import RequestForm from './RequestForm';
import PolicyVideo from './PolicyVideo';
import { VinylLoading } from './GrooveBug';
import { FormSkeleton, RecordSkeletons, SkeletonLine } from './LoadingSkeletons';

export default function CartPage({ onSaved }) {
  const cart = useCart(); const account = useAccount();
  const location = useLocation();
  const heading = useRef(null);
  const [showControls, setShowControls] = useState(false);
  const focusReview = location.state?.focusReview;
  useEffect(() => { if (focusReview) heading.current?.focus({ preventScroll: true }); }, [location.key, focusReview]);
  const waitingForCart = cart.loading && !cart.error;
  const waitingForAccount = waitingForCart && account.status === 'loading';
  const hasItems = cart.cart.length > 0;
  const subtotal = cart.cart.reduce((sum, item) => ({
    indicativeSubtotal: sum.indicativeSubtotal + (item.price || 0) * item.quantity,
    indicativeSubtotalMax: sum.indicativeSubtotalMax === null || item.priceType === 'starting' ? null : sum.indicativeSubtotalMax + (item.priceMax ?? item.price ?? 0) * item.quantity,
    hasQuotation: sum.hasQuotation || item.priceType === 'quote',
  }), { indicativeSubtotal: 0, indicativeSubtotalMax: 0, hasQuotation: false });

  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-cart-page">
    <h1 ref={heading} tabIndex={-1}>Review request</h1>
    {account.status === 'error' && <p role="alert">{account.error} <button className="gb-text-link" onClick={account.retry}>Retry account</button></p>}
    {cart.error && account.status !== 'error' && <p role="alert">{cart.error} <button className="gb-text-link" onClick={cart.reload}>Reload cart</button></p>}
    {!cart.loading && !cart.error && !hasItems && <div className="gb-empty">Your cart is empty. <Link className="gb-text-link" to="/shop">Explore designs</Link></div>}
    <div className={waitingForCart || hasItems ? 'gb-cart-layout' : undefined}>
    {waitingForCart && <section className="gb-loading-panel gb-cart-loading" aria-label="Selected items">
      <VinylLoading compact>Loading your request cart…</VinylLoading><RecordSkeletons cardClass="gb-cart-item" />
    </section>}
    {hasItems && <section className={`gb-cart-items${showControls ? ' show-controls' : ''}`} aria-label="Selected items">
      <button type="button" className="gb-text-link gb-cart-edit-toggle" aria-controls="request-items" aria-expanded={showControls} onClick={() => setShowControls(value => !value)}>{showControls ? 'Hide item controls' : 'Edit items'}</button>
      <div id="request-items">{cart.cart.map(item => <article key={item.cartId} className="gb-cart-item">
      <h2>{catalogTitle(item, true)}</h2><p>{optionLabel(item.options) || item.size}</p><p>{itemPrice(item)} · Quantity: {item.quantity}</p>
      {item.mode === 'custom' && <p className="gb-cart-custom">Customization request{item.customization ? ` · ${item.customization}` : ''}{item.printText ? ` · Print text: ${item.printText}` : ''}{item.preferredColor ? ` · Preferred colour: ${item.preferredColor}` : ''}{item.references?.length ? ` · ${item.references.length} reference image(s)` : ''}</p>}
      {item.deliveryRule === 'kolkata' && <p>Kolkata delivery only. Enter your city and address below so we can confirm delivery.</p>}
      <div className="gb-quantity"><button aria-label={`Decrease ${catalogTitle(item, true)}`} onClick={() => cart.updateQuantity(item.cartId, -1).catch(() => {})}>−</button><button aria-label={`Increase ${catalogTitle(item, true)}`} disabled={item.quantity >= 50} onClick={() => cart.updateQuantity(item.cartId, 1).catch(() => {})}>+</button>
        <Link className="gb-text-link" to={`/product/${encodeURIComponent(item.product)}`} state={{ editSelection: item.cartId, identity: account.identity }} aria-label={`Edit selection for ${catalogTitle(item, true)}`}>Edit selection</Link>
        <button className="gb-text-link" onClick={() => cart.removeFromCart(item.cartId).catch(() => {})}>Remove</button></div>
    </article>)}</div>
    </section>}
    <div key="contact">
      {hasItems && <div className="gb-review-total"><p className="gb-price">Estimated item subtotal · {totalsLabel(subtotal)}</p><p className="gb-muted">Shipping calculated separately. We confirm the final amount before payment.</p></div>}
      {waitingForCart && !waitingForAccount && <div className="gb-review-total gb-skeleton-lines" aria-hidden="true"><SkeletonLine width="60%" size="label" /><SkeletonLine width="92%" /><SkeletonLine width="42%" /></div>}
      {waitingForAccount ? <div className="gb-account-panel"><h2>Contact and delivery</h2><FormSkeleton fields={3} /></div> :
        <RequestForm key={account.identity} onSaved={onSaved} draftWhileLoading={waitingForCart} />}
      {hasItems && <details className="gb-product-notes gb-review-policy"><summary>Why are orders prepaid?</summary><PolicyVideo topic="prepaid" /></details>}
    </div>
    </div>
  </main>;
}
