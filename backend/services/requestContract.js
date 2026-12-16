import { createHash } from 'node:crypto';
import Product from '../models/Product.js';
import { fields, text, phone, objectId, fail, HttpError } from '../lib/validation.js';
import { catalogAsset, catalogSelection, readSelection } from './catalog.js';
import { canCustomizeProduct, customRequestOnly, minimumRequestQuantity, requestUnitPrice } from '../../shared/requestPricing.js';

export const publicAvailability = { isActive: { $ne: false }, inStock: true, upcoming: { $ne: true } };
export const selectionKey = item => JSON.stringify([
  String(item.product), item.variantId || [item.options?.size || '', item.options?.fit || ''],
  item.mode || (item.customization?.text || item.customizationText ? 'custom' : 'original'),
  item.customizationText ?? (typeof item.customization === 'string' ? item.customization : item.customization?.text) ?? '',
  item.printText || '', item.preferredColor || '', [...(item.references || [])].sort(),
]);
export function validateInput(body) {
  fields(body, ['items', 'contact', 'delivery', 'notes']);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 30) fail('Choose between 1 and 30 items');
  const items = body.items.map(item => ({ ...readSelection(item), productId: objectId(item.productId).toLowerCase() }));
  if (new Set(items.flatMap(item => item.references)).size > 3) fail('Attach up to three reference images per request');
  fields(body.contact, ['name', 'phone', 'preferredMethod']);
  const preferredMethod = body.contact.preferredMethod || 'whatsapp';
  if (!['whatsapp', 'phone'].includes(preferredMethod)) fail('Invalid contact preference');
  const contact = { name: text(body.contact.name, 'name', 100), phone: phone(body.contact.phone), preferredMethod };
  fields(body.delivery || {}, ['city', 'state', 'postalCode', 'address']);
  const delivery = Object.fromEntries(['city', 'state', 'postalCode', 'address'].map(k => [k, text(body.delivery?.[k], k, k === 'address' ? 300 : 80, false)]));
  if (delivery.postalCode && !/^[A-Za-z\d -]{3,12}$/u.test(delivery.postalCode)) fail('Invalid postal code');
  return { items, contact, delivery, notes: text(body.notes, 'notes', 1000, false) };
}
export const inputHash = input => {
  // Retain the original normalized hash for requests made by the previous client.
  const items = input.items.map(item => {
    if (item.variantId || item.mode || item.preferredColor || item.printText || item.references.length || Object.entries(item.options).some(([key, value]) => !['size', 'fit'].includes(key) && value)) return item;
    const { productId, quantity, options, customization } = item;
    return { productId, quantity, options: { size: options.size, fit: options.fit }, customization };
  });
  return createHash('sha256').update(JSON.stringify({ ...input, items })).digest('hex');
};
export function validateOptions(product, options) {
  const offered = (product.sizes || []).map(s => s.size).filter(Boolean);
  const sizes = offered.length ? offered : product.category === 'Tees' ? ['S', 'M', 'L', 'XL', 'XXL'] : product.category === 'Posters' ? ['A5', 'A4', 'A3'] : [];
  if (sizes.length && !sizes.includes(options.size)) fail('Choose a supported size');
  if (!sizes.length && options.size) fail('This product has no size options');
  if (product.category === 'Tees') {
    if (!['Regular Fit', 'Oversized Fit'].includes(options.fit)) fail('Choose a supported fit');
  } else if (options.fit) fail('This product has no fit options');
}
export function snapshot(product, item) {
  const custom = item.mode === 'custom' || !!(item.customization || item.printText || item.preferredColor || item.references?.length);
  if (item.mode === 'original' && custom) fail('Choose customization before adding design instructions');
  if (custom && !canCustomizeProduct(product)) fail('This product is unavailable for customization');
  if (!custom && customRequestOnly(product)) fail(`${product.name} is custom-only. Edit the selection to personalise it, or remove it from your cart.`);
  if (!custom && product.inStock !== true) fail(`${product.name} is out of stock. Remove it from your cart to continue.`);
  if (product.designKind === 'custom-base' && !custom) fail('Describe your own design or attach a reference');
  if (custom && !item.customization && !item.printText && !item.references?.length) fail('Describe the idea or attach a reference image');
  const minimumQuantity = minimumRequestQuantity(product, custom);
  if (item.quantity < minimumQuantity) fail(`Choose at least ${minimumQuantity} for the custom ${product.name} selection.`, 422);
  if (product.productType) {
    const selection = catalogSelection(product, item);
    const unitPrice = requestUnitPrice(product, custom);
    if (unitPrice) Object.assign(selection, unitPrice, { pricingBasis: custom ? 'custom_request' : 'catalog_product' });
    const { price, priceMax, options, priceType } = selection;
    if (!['fixed', 'starting', 'range', 'quote'].includes(priceType) || (priceType !== 'quote' && (!Number.isFinite(price) || price < 0 || price > 1000000)) || (priceType === 'range' && (!Number.isFinite(priceMax) || priceMax < price || priceMax > 1000000))) fail('Catalog pricing needs staff review', 409);
    return { ...selection, ...designSnapshot(product, item, custom), minimumQuantity, size: [options.fit, options.size].filter(Boolean).join(' / '),
      totalPrice: price === null ? null : price * item.quantity, totalPriceMax: priceMax === undefined ? undefined : priceMax * item.quantity };
  }
  if (item.variantId || Object.entries(item.options).some(([key, value]) => !['size', 'fit'].includes(key) && value)) fail('Invalid product options');
  validateOptions(product, item.options);
  const variant = product.sizes?.find(s => s.size === item.options.size);
  // Existing data does not define an oversized-fit price. Never invent a premium.
  const knownVariant = item.options.fit !== 'Oversized Fit' && (!item.options.size || Number.isFinite(variant?.price));
  const price = knownVariant && variant ? variant.price : product.price;
  if (!Number.isFinite(price) || price < 0 || price > 1000000) fail('Catalog pricing needs staff review', 409);
  const priceType = product.priceType === 'fixed' && knownVariant ? 'fixed' : 'starting';
  return { ...designSnapshot(product, item, custom), options: { size: item.options.size, fit: item.options.fit }, size: [item.options.fit, item.options.size].filter(Boolean).join(' / '),
    price, totalPrice: price * item.quantity, priceType,
    pricingBasis: knownVariant ? (variant ? 'catalog_size_price' : 'catalog_base_price') : 'catalog_starting_price_variant_to_be_confirmed' };
}
function designSnapshot(product, item, custom) {
  return { product: product._id, name: product.name, image: catalogAsset(product.image) ? product.image : '', productType: product.productType,
    designName: product.designName, designKey: product.designKey, material: product.material, quantity: item.quantity, variantId: item.variantId || undefined,
    customization: item.customization, printText: item.printText, preferredColor: item.preferredColor, references: item.references,
    mode: custom ? 'custom' : 'original' };
}
export async function selectionResults(items) {
  if (!items.length) return [];
  const ids = [...new Set(items.map(i => i.productId))];
  const products = await Product.find({ isActive: { $ne: false }, upcoming: { $ne: true }, _id: { $in: ids } }).lean();
  const byId = new Map(products.map(product => [String(product._id), product]));
  return items.map(item => {
    try {
      const product = byId.get(item.productId);
      if (!product) fail('This product is unavailable. Remove it from your cart to continue.');
      return { snapshot: snapshot(product, item) };
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      return { error };
    }
  });
}
export async function validatedSnapshots({ items }) {
  return (await selectionResults(items)).map(result => {
    if (result.error) throw result.error;
    return result.snapshot;
  });
}
export const transitions = {
  submitted: ['contacted', 'cancelled', 'declined'], contacted: ['confirmed', 'declined', 'cancelled'], confirmed: ['cancelled'], declined: [], cancelled: [],
};
