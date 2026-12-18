import { fail, fields, integer, text } from '../lib/validation.js';
import { apparelFit, apparelTypes, toteTypes } from '../../shared/catalogTypes.js';
import { madeToOrderTypes } from '../../shared/requestPricing.js';
export { catalogTypes } from '../../shared/catalogTypes.js';
export const poloFabrics = ['Polyester', 'Loop Knit', 'Cotton Loop Knit', 'Cooltee', 'Bio-Washed Cotton', 'Cotton Lycra'];
export const priceTypes = ['fixed', 'starting', 'range', 'quote'];
export const optionKeys = ['size', 'fit', 'color', 'fabric', 'gsm', 'quality'];
export const requiresOptions = productType => apparelTypes.includes(productType) || toteTypes.includes(productType);
export const publicCatalog = { isActive: { $ne: false }, $or: [{ inStock: true }, { upcoming: true }, { designKind: 'showcase' },
  { inStock: false, designKind: { $ne: 'custom-base' } }, { productType: { $in: madeToOrderTypes }, customizable: { $ne: false } }] };
export const customizableCatalog = { customizable: { $ne: false }, upcoming: { $ne: true }, productType: { $ne: 'badge' },
  $or: [{ inStock: true }, { productType: { $in: madeToOrderTypes } }] };
export const catalogAsset = value => typeof value === 'string' && (/^\/images\/[\w./ -]+$/u.test(value) && !value.includes('..') || /^https:\/\/[a-z\d.-]+\/[\w./%~-]+$/iu.test(value));

export function readSelection(item) {
  fields(item, ['productId', 'quantity', 'options', 'customization', 'variantId', 'mode', 'printText', 'preferredColor', 'references']);
  fields(item.options ?? {}, optionKeys);
  const options = Object.fromEntries(optionKeys.map(key => [key, text(item.options?.[key], key, 60, false)]));
  const references = item.references ?? [];
  if (!Array.isArray(references) || references.length > 3 || new Set(references).size !== references.length || references.some(id => typeof id !== 'string' || !/^[a-f0-9]{32}$/u.test(id))) fail('Choose up to three valid reference images');
  if (item.mode !== undefined && !['original', 'custom'].includes(item.mode)) fail('Invalid request mode');
  return { quantity: integer(item.quantity, 'quantity', 1, 50), options,
    variantId: text(item.variantId, 'option combination', 60, false), mode: item.mode,
    customization: text(item.customization, 'customization', 500, false), preferredColor: text(item.preferredColor, 'preferred colour', 80, false),
    printText: text(item.printText, 'print text', 160, false), references };
}

export function catalogSelection(product, item) {
  const variants = product.variants || [];
  if (requiresOptions(product.productType) && !variants.length) fail('This product is awaiting approved options', 409);
  const variant = variants.find(choice => choice.key === item.variantId);
  if (variants.length ? !variant : !!item.variantId) fail('Choose a supported option combination');
  if (Object.values(item.options).some(Boolean)) fail('Select a saved option combination for this product');
  const options = Object.fromEntries(optionKeys.flatMap(key => variant?.[key] ? [[key, variant[key]]] : []));
  const fit = apparelFit(product.productType);
  if (fit) options.fit = fit;
  const priceType = variant?.priceType || product.priceType;
  return { options, priceType, price: priceType === 'quote' ? null : variant?.price ?? product.price,
    priceMax: priceType === 'range' ? variant?.priceMax ?? product.priceMax : undefined,
    deliveryRule: product.productType === 'large-poster' ? 'kolkata' : product.deliveryRule || 'india',
    pricingBasis: variant ? 'catalog_combination' : 'catalog_product' };
}

export function checkDelivery(items, delivery) {
  const restricted = items.filter(item => item.deliveryRule === 'kolkata');
  if (!restricted.length) return;
  const affected = restricted.map(item => item.name).filter(Boolean).join(', ');
  if (!['kolkata', 'calcutta', 'কলকাতা'].includes(delivery.city.toLowerCase())) fail(`13 × 19-inch posters are available only for delivery in Kolkata.${affected ? ` Affected items: ${affected}.` : ''} For delivery elsewhere, edit your cart to choose A4 or remove the affected items.`, 422);
  if (!delivery.address) fail('Enter your Kolkata delivery address for the 13 × 19-inch poster.', 422);
}

export function summarizePrices(items) {
  const hasQuotation = items.some(item => item.priceType === 'quote');
  const subtotal = items.reduce((sum, item) => sum + (item.totalPrice ?? 0), 0);
  const hasOpenUpper = items.some(item => ['starting', 'quote'].includes(item.priceType));
  return { currency: 'INR', indicativeSubtotal: hasQuotation ? null : subtotal,
    indicativeSubtotalMax: hasOpenUpper ? null : items.reduce((sum, item) => sum + (item.totalPriceMax ?? item.totalPrice ?? 0), 0), hasQuotation,
    finalPrice: 'to_be_confirmed', shipping: 'to_be_confirmed' };
}
