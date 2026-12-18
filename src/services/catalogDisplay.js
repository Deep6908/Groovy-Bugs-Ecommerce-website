import { canCustomizeProduct, requestUnitPrice } from '../../shared/requestPricing';
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const rupees = amount => inr.format(amount);
export function itemPrice({ price, priceType, priceMax }) {
  if (priceType === 'quote' || !Number.isFinite(price)) return 'Quotation required';
  if (priceType === 'range' && Number.isFinite(priceMax)) return `${rupees(price)}–${rupees(priceMax)} indicative`;
  return priceType === 'fixed' ? `${rupees(price)} item price` : `From ${rupees(price)}`;
}
export function totalsLabel(pricing) {
  if (pricing?.hasQuotation || !Number.isFinite(pricing?.indicativeSubtotal)) return 'Some items require a quotation';
  const min = rupees(pricing.indicativeSubtotal);
  const max = pricing.indicativeSubtotalMax;
  if (Number.isFinite(max) && max !== pricing.indicativeSubtotal) return `${min}–${rupees(max)}`;
  return max === null ? `From ${min}` : min;
}
export const catalogPath = product => `/product/${encodeURIComponent(product.seo?.slug || product._id)}`;
const correctedTitles = [
  ['Linkin Park ? In the End', 'Linkin Park — In the End'],
  ['Attack on Titan ? Levi', 'Attack on Titan — Levi'],
  ['Billie Eilish ? What Was I Made For?', 'Billie Eilish — What Was I Made For?'],
  ['Platform 9?', 'Platform 9¾'],
  ['The Beatles ? Starry Night', 'The Beatles — Starry Night'],
  ['Arctic Monkeys ? 505', 'Arctic Monkeys — 505'],
];
export function catalogTitle(product, full = false) {
  const title = full ? product.name || product.designName : product.designName || product.name;
  const match = correctedTitles.find(([stored]) => title === stored || title?.startsWith(`${stored} `));
  return (match ? title.replace(...match) : title)?.replace('13 ? 19-inch Poster', '13 × 19-inch Poster');
}
export const optionLabel = options => [options?.fit, options?.size === '13 ? 19 in' ? '13 × 19 in' : options?.size, options?.color, options?.fabric, options?.gsm && `${options.gsm} GSM`, options?.quality].filter(Boolean).join(' · ');
export const choicePrice = (product, variant, custom = false) => requestUnitPrice(product, custom) ||
  { price: variant?.price ?? product.price, priceType: variant?.priceType || product.priceType, priceMax: variant?.priceMax ?? product.priceMax };
export const canCustomize = canCustomizeProduct;
export function adminProductAvailability(product) {
  if (product.isActive === false) return 'disabled';
  if (product.upcoming === true) return 'upcoming';
  return product.inStock === true ? 'available' : 'unavailable';
}

const variantFields = [['quality', 'Quality'], ['fit', 'Fit'], ['fabric', 'Fabric'], ['gsm', 'Fabric weight'], ['size', 'Size'], ['color', 'Colour']];
const valuesFor = (variants, key) => [...new Set(variants.map(variant => String(variant[key] ?? '')))];
export function resolveVariantChoices(variants, selections, combination, garmentFit) {
  let matches = variants;
  let pending = false;
  const groups = [];
  const fixed = {};
  const chosen = {};
  for (const [key, label] of variantFields) {
    if (key === 'fit' && garmentFit) continue;
    const allValues = valuesFor(variants, key);
    if (!allValues.length || allValues.includes('')) continue;
    if (allValues.length === 1) {
      fixed[key] = allValues[0];
      continue;
    }
    const values = pending ? allValues : valuesFor(matches, key);
    const value = pending ? '' : (values.includes(String(selections[key])) ? String(selections[key]) : values.length === 1 ? values[0] : '');
    groups.push({ key, label, values, value, waiting: pending });
    if (!value) { pending = true; continue; }
    chosen[key] = value;
    matches = matches.filter(variant => String(variant[key]) === value);
  }
  const variant = pending ? undefined : matches.length === 1 ? matches[0] : matches.find(candidate => candidate.key === combination);
  return { groups, fixed, chosen, matches, pending, variant };
}
