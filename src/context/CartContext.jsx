import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAccount } from './AccountContext';
import { cartAPI, errorMessage } from '../services/api';
import { toast } from 'react-toastify';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { optionLabel } from '../services/catalogDisplay';
import { minimumRequestQuantity, requestUnitPrice } from '../../shared/requestPricing';
const CartContext = createContext();
export const useCart = () => useContext(CartContext);
const guestCartKey = 'groovy-guest-cart';
const readGuestCart = () => {
  const value = JSON.parse(localStorage.getItem(guestCartKey) || '[]');
  return Array.isArray(value) ? { items: value, transfers: {} } : value;
};
const withGuestCart = action => navigator.locks?.request(guestCartKey, action) ?? action();
const optionsOf = item => {
  if (item.options || item.variantId) return item.options || {};
  const parts = (item.size || '').split(' / ');
  return parts.length === 2 ? { fit: parts[0], size: parts[1] } : { size: parts[0] || '', fit: '' };
};
const normalize = item => {
  const product = item.productId || item.product?._id || item.product || item._id;
  const options = optionsOf(item);
  const customization = typeof item.customization === 'string' ? item.customization : item.customization?.text || '';
  const mode = item.mode || (customization ? 'custom' : 'original');
  const selection = item.variantId || [options.size || '', options.fit || ''];
  return { ...item, product, productId: product, options, size: optionLabel(options), customization, mode,
    cartId: JSON.stringify([product, selection, mode, customization, item.printText || '', item.preferredColor || '', [...(item.references || [])].sort()]),
    minimumQuantity: minimumRequestQuantity(item, mode === 'custom'),
    priceType: item.priceType || 'starting', ...requestUnitPrice(item, mode === 'custom') };
};
export function cartItemIssue(item) {
  if (item.issue) return item.issue;
  if (item.productType === 'large-poster' && item.mode !== 'custom') return 'This poster is custom-only. Edit the selection to personalise it, or remove it.';
  if (item.quantity < item.minimumQuantity) return `Choose at least ${item.minimumQuantity} for this custom design.`;
  return '';
}
export const cartPayload = items => items.map(item => ({ productId: item.product, quantity: item.quantity,
  options: item.productType || item.variantId ? {} : item.options, ...(item.variantId ? { variantId: item.variantId } : {}),
  mode: item.mode, customization: item.customization || '', printText: item.printText, preferredColor: item.preferredColor, references: item.references }));
export function remainingAfterSubmission(current, submitted) {
  const sameSelection = (old, current) => old.cartId === current.cartId && old.quantity === current.quantity;
  return current.filter(item => !submitted.some(old => sameSelection(normalize(old), normalize(item))));
}
export function CartProvider({ children }) {
  const account = useAccount();
  const identity = account.identity;
  const customerId = account.user?.clerkId;
  const [state, setState] = useState({ identity: null, items: [], revision: 0, loading: true, error: '' });
  const current = useRef(state); current.current = state;
  const identityRef = useRef(identity); identityRef.current = identity;
  const queue = useRef(Promise.resolve());
  const load = useCallback(async signal => {
    if (account.status !== 'ready') return;
    setState({ identity, items: [], revision: 0, loading: true, error: '' });
    try {
      let mergeError = '';
      let data;
      if (customerId) {
        try {
          data = await withGuestCart(async () => {
            if (identityRef.current !== identity || signal?.aborted) return;
            const storage = readGuestCart();
            let transfer = storage.transfers[customerId];
            if (!transfer && storage.items.length) {
              // Recover an ambiguous guest submission before copying its selections.
              if (sessionStorage.getItem('request-intent:guest')) return;
              transfer = { mergeKey: crypto.randomUUID(), items: storage.items.map(normalize),
                guestToken: sessionStorage.getItem('groovy-guest-session') || localStorage.getItem('groovy-guest-session') };
              storage.transfers[customerId] = transfer;
              storage.items = [];
              localStorage.setItem(guestCartKey, JSON.stringify(storage));
            }
            if (!transfer) return;
            const finish = restore => {
              const latest = readGuestCart();
              if (latest.transfers[customerId]?.mergeKey !== transfer.mergeKey || (restore && latest.items.length)) return;
              delete latest.transfers[customerId];
              if (restore) latest.items = transfer.items;
              localStorage.setItem(guestCartKey, JSON.stringify(latest));
            };
            try {
              const result = await cartAPI.mergeGuest(customerId, { ...transfer, items: cartPayload(transfer.items) }, signal);
              finish(false);
              return result.cart;
            } catch (error) {
              // An uncertain response stays tied to this account and the original key.
              if ([400, 422].includes(error.response?.status)) finish(true);
              throw error;
            }
          });
        } catch (error) { mergeError = errorMessage(error); }
        if (identityRef.current !== identity || signal?.aborted) return;
        data ||= (await cartAPI.getCart(customerId, signal)).cart;
      } else data = { items: readGuestCart().items, revision: 0 };
      if (identityRef.current === identity && !signal?.aborted) {
        const value = { identity, items: data.items.map(normalize), revision: data.revision, loading: false, error: '', mergeError };
        current.current = value;
        setState(value);
      }
    } catch (error) { if (!signal?.aborted && identityRef.current === identity) setState({ identity, items: [], revision: 0, loading: false, error: errorMessage(error) }); }
  }, [identity, account.status, customerId]);
  useEffect(() => { const controller = new AbortController(); queue.current = Promise.resolve(); load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => {
    if (identity !== 'guest') return;
    const showGuestCart = event => {
      if (event.key === guestCartKey) load();
    };
    window.addEventListener('storage', showGuestCart);
    return () => window.removeEventListener('storage', showGuestCart);
  }, [identity, load]);
  const mutate = (recipe, notify = true) => {
    const owner = identity;
    const job = queue.current.catch(() => {}).then(async () => {
      if (identityRef.current !== owner || current.current.identity !== owner || current.current.loading || current.current.error) throw new Error('Cart is not ready');
      const before = current.current;
      let next;
      if (customerId) next = (await cartAPI.updateCart(customerId, cartPayload(recipe(before.items)), before.revision)).cart;
      else next = await withGuestCart(() => {
        if (identityRef.current !== owner) throw new Error('Cart changed. Please try again.');
        const storage = readGuestCart();
        storage.items = recipe(storage.items.map(normalize));
        localStorage.setItem(guestCartKey, JSON.stringify(storage));
        return { items: storage.items, revision: before.revision + 1 };
      });
      if (identityRef.current !== owner) return;
      const value = { identity: owner, items: next.items.map(normalize), revision: next.revision, loading: false, error: '', mergeError: before.mergeError };
      current.current = value; setState(value);
    });
    queue.current = job;
    return notify ? job.catch(error => { toast.error(error.response || error.code ? errorMessage(error) : error.message, { role: 'alert' }); throw error; }) : job;
  };
  const visible = state.identity === identity && account.status === 'ready' ? state : { items: [], loading: true, error: '' };
  const addToCart = async (product, quantity = 1) => {
    const next = normalize({ ...product, product: product._id || product.product, quantity });
    await mutate(items => {
      const old = items.find(i => i.cartId === next.cartId);
      if ((old?.quantity || 0) + quantity > 50 || (!old && items.length >= 30)) throw new Error('The request cart allows 30 items and up to 50 units per selection.');
      return old ? items.map(i => i.cartId === next.cartId ? { ...i, quantity: i.quantity + quantity } : i) : [...items, next];
    }, false);
    toast.success(({ closeToast }) => <div className="gb-cart-toast-content">
      <strong>Added to cart</strong>
      <Link to="/cart" onClick={() => closeToast()}>View cart <ArrowRight size={15} aria-hidden="true" /></Link>
    </div>, { toastId: 'cart-added', className: 'gb-cart-toast', closeOnClick: false });
  };
  const editSelection = async (original, product, quantity) => {
    const next = normalize({ ...product, product: product._id || product.product, quantity });
    await mutate(items => {
      const old = items.find(item => item.cartId === original.cartId);
      if (!old || old.quantity !== original.quantity) throw new Error('This selection changed. Return to your request and reopen it.');
      if (old.cartId === next.cartId) return items.map(item => item.cartId === old.cartId ? next : item);
      const duplicate = items.find(item => item.cartId === next.cartId);
      if (!duplicate) return items.map(item => item.cartId === old.cartId ? next : item);
      if (duplicate.quantity + quantity > 50) throw new Error('Choose up to 50 units per selection, including units already in your request.');
      return items.filter(item => item.cartId !== old.cartId).map(item => item.cartId === duplicate.cartId ? { ...next, quantity: duplicate.quantity + quantity } : item);
    }, false);
  };
  const removeFromCart = id => mutate(items => items.filter(i => i.cartId !== id));
  const updateQuantity = (id, change) => mutate(items => items.map(i => i.cartId === id && i.quantity + change >= (i.minimumQuantity || 1)
    ? { ...i, quantity: Math.min(50, i.quantity + change) } : i));
  return <CartContext.Provider value={{ cart: visible.items, loading: visible.loading, error: visible.error || (account.status === 'error' ? account.error : ''),
    mergeError: visible.mergeError,
    reload: () => load(), addToCart, editSelection, removeFromCart, updateQuantity, clearCart: () => mutate(() => []),
    acceptSubmission: submitted => mutate(items => remainingAfterSubmission(items, submitted)),
    getGroupedCart: () => visible.items.map(i => ({ ...i, _id: i.product, id: i.product })),
    getCartCount: () => visible.items.reduce((sum, i) => sum + i.quantity, 0),
  }}>{children}</CartContext.Provider>;
}
