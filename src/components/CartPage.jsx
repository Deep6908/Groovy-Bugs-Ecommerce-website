import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { cartItemIssue, useCart } from '../context/CartContext';
import { useAccount } from '../context/AccountContext';
import { catalogTitle, itemPrice, optionLabel, totalsLabel } from '../services/catalogDisplay';
import RequestForm from './RequestForm';
import PolicyVideo from './PolicyVideo';
import { VinylLoading } from './GrooveBug';
import { FormSkeleton, RecordSkeletons, SkeletonLine } from './LoadingSkeletons';

function CartItem({ item, cart, identity, review }) {
  const title = catalogTitle(item, true);
  const options = optionLabel(item.options) || item.size;
  const issue = cartItemIssue(item);
  return <article className="gb-cart-item">
    <div className="gb-cart-item-main">
      {item.image && <img className="gb-cart-thumbnail" src={item.image} loading="lazy" alt="" />}
      <div className="gb-cart-item-copy">
        <h2>{title}</h2>
        {options && <p className="gb-muted">{options}</p>}
        <p className="gb-cart-item-price">{itemPrice(item)}</p>
        {item.minimumQuantity > 1 && <p className="gb-muted">Minimum {item.minimumQuantity} per design</p>}
        {issue && <p className="gb-error">{issue}</p>}
        {review && <p className="gb-cart-line-count">Quantity: {item.quantity}</p>}
        {item.deliveryRule === 'kolkata' && <p className="gb-cart-delivery">Kolkata delivery only</p>}
        {item.mode === 'custom' && <div className="gb-cart-custom">
          <strong>Custom design</strong>
          {item.customization && <p>{item.customization}</p>}
          {item.printText && <p>Print text: {item.printText}</p>}
          {item.preferredColor && <p>Preferred colour: {item.preferredColor}</p>}
          {!!item.references?.length && <p>{item.references.length} reference {item.references.length === 1 ? 'image' : 'images'}</p>}
        </div>}
      </div>
    </div>
    {!review && <div className="gb-cart-item-actions">
      <div className="gb-cart-stepper" role="group" aria-label={`Quantity for ${title}`}>
        <button aria-label={`Decrease ${title}`} disabled={item.quantity <= (item.minimumQuantity || 1)} onClick={() => cart.updateQuantity(item.cartId, -1).catch(() => {})}>−</button>
        <span>Quantity: {item.quantity}</span>
        <button aria-label={`Increase ${title}`} disabled={item.quantity >= 50} onClick={() => cart.updateQuantity(item.cartId, 1).catch(() => {})}>+</button>
      </div>
      <div className="gb-cart-line-links">
        <Link className="gb-text-link" to={`/product/${encodeURIComponent(item.product)}`} state={{ editSelection: item.cartId, identity }} aria-label={`Edit selection for ${title}`}>Edit selection</Link>
        <button className="gb-text-link" aria-label={`Remove ${title}`} onClick={() => cart.removeFromCart(item.cartId).catch(() => {})}>Remove</button>
      </div>
    </div>}
  </article>;
}

export default function CartPage({ review = false }) {
  const cart = useCart();
  const account = useAccount();
  const { key, state } = useLocation();
  const heading = useRef(null);
  const detailsHeading = useRef(null);
  const hasItems = cart.cart.length > 0;
  const hasIssues = cart.cart.some(cartItemIssue);
  const focusDetails = review && state?.focusRequest;
  useEffect(() => {
    if (!focusDetails) {
      if (state?.focusCart) heading.current?.focus({ preventScroll: true });
      return;
    }
    const target = detailsHeading.current;
    if (!target) {
      heading.current?.focus();
      return;
    }
    const frame = requestAnimationFrame(() => {
      target.focus({ preventScroll: true });
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [key, state, focusDetails, hasItems]);
  const waitingForCart = cart.loading && !cart.error;
  const quoteCount = cart.cart.filter(item => item.priceType === 'quote').length;
  const pricedItems = cart.cart.filter(item => item.priceType !== 'quote');
  const subtotal = pricedItems.reduce((sum, item) => ({
    indicativeSubtotal: sum.indicativeSubtotal + (item.price || 0) * item.quantity,
    indicativeSubtotalMax: sum.indicativeSubtotalMax === null || item.priceType === 'starting'
      ? null : sum.indicativeSubtotalMax + (item.priceMax ?? item.price ?? 0) * item.quantity,
  }), { indicativeSubtotal: 0, indicativeSubtotalMax: 0 });

  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-cart-page">
    <header className="gb-cart-heading">
      <h1 ref={heading} tabIndex={-1}>{review ? 'Review request' : 'Your cart'}</h1>
      {review ? <Link className="gb-text-link" to="/cart" state={{ focusCart: true }}>Edit cart</Link>
        : hasItems && <Link className="gb-text-link" to="/shop">Continue shopping</Link>}
    </header>
    {account.status === 'error' && <p role="alert">{account.error} <button className="gb-text-link" onClick={account.retry}>Retry account</button></p>}
    {cart.error && account.status !== 'error' && <p role="alert">{cart.error} <button className="gb-text-link" onClick={cart.reload}>Reload cart</button></p>}
    {cart.mergeError && <p role="alert">Your guest selections are still saved. {cart.mergeError} <button className="gb-text-link" onClick={cart.reload}>Retry moving selections</button></p>}
    {!cart.loading && !cart.error && !hasItems && <div className="gb-empty">Your cart is empty. <Link className="gb-text-link" to="/shop">Explore designs</Link></div>}
    <div className={waitingForCart || hasItems ? 'gb-cart-layout' : undefined}>
      {waitingForCart && <section className="gb-loading-panel gb-cart-loading" aria-label="Selected items">
        <VinylLoading compact>Loading your cart…</VinylLoading><RecordSkeletons cardClass="gb-cart-item" />
      </section>}
      {hasItems && <section className="gb-cart-items" aria-label="Selected items">
        {cart.cart.map(item => <CartItem key={item.cartId} item={item} cart={cart} identity={account.identity} review={review} />)}
      </section>}
      <div className={hasItems && !review ? 'gb-cart-summary' : focusDetails ? 'gb-cart-review-enter' : undefined}>
        {hasItems && <section className="gb-review-total" aria-label="Price estimate">
          <p className="gb-cart-estimate"><span>Estimated item subtotal</span>{pricedItems.length > 0 && <strong>{totalsLabel(subtotal)}</strong>}</p>
          {quoteCount > 0 && <p>{quoteCount === 1 ? '1 selection needs a quote.' : `${quoteCount} selections need a quote.`}{pricedItems.length > 0 && ' The estimate covers priced items only.'}</p>}
          <p className="gb-muted">Shipping is calculated separately. We’ll confirm the final amount before sharing prepayment instructions.</p>
        </section>}
        {waitingForCart && account.status !== 'loading' && <div className="gb-review-total gb-skeleton-lines" aria-hidden="true"><SkeletonLine width="60%" size="label" /><SkeletonLine width="92%" /><SkeletonLine width="42%" /></div>}
        {waitingForCart && account.status === 'loading'
          ? review && <div className="gb-account-panel"><h2>Contact and delivery</h2><FormSkeleton fields={3} /></div>
          : <RequestForm key={account.identity} visible={review} draftWhileLoading={waitingForCart} headingRef={detailsHeading} />}
        {hasItems && review && <details className="gb-product-notes gb-review-policy"><summary>Why are orders prepaid?</summary><PolicyVideo topic="prepaid" /></details>}
        {hasItems && !review && (hasIssues
          ? <p className="gb-error" role="status">Update or remove the marked selections to continue.</p>
          : <Link className="gb-button" to="/cart/review" state={{ focusRequest: true }}>Continue to request <ArrowRight size={17} aria-hidden="true" /></Link>)}
      </div>
    </div>
  </main>;
}
