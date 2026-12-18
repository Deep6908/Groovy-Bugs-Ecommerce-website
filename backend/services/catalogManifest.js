import { catalogAsset, catalogTypes, optionKeys, poloFabrics, priceTypes, requiresOptions } from './catalog.js';
import { fail, fields, integer, text } from '../lib/validation.js';
import { apparelTypes, publicProductType } from '../../shared/catalogTypes.js';

const key = (value, label) => {
  const result = text(value, label, 100);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(result)) fail(`Invalid ${label}`);
  return result;
};
const image = value => {
  if (!catalogAsset(value)) fail('Use a stable HTTPS image URL or a local /images/ path');
  return value;
};
function pricing(value) {
  if (!priceTypes.includes(value.priceType)) fail('Invalid pricing type');
  if (value.priceType === 'quote') {
    if (value.price != null || value.priceMax != null) fail('Quotation pricing cannot have an amount');
    return { priceType: 'quote', price: null, priceMax: null };
  }
  const price = integer(value.price, 'item price', 0, 1000000);
  if (value.priceType !== 'range' && value.priceMax != null) fail('Only range pricing accepts an upper price');
  return { priceType: value.priceType, price, priceMax: value.priceType === 'range' ? integer(value.priceMax, 'upper price', price, 1000000) : null };
}

function withDefaultPrice(value, fallback) {
  return value.priceType === undefined && value.price === undefined && value.priceMax === undefined ? fallback : pricing(value);
}

const totePrices = new Map([['regular cotton', [350, 400]], ['standard', [350, 400]], ['premium cotton', [450, 500]], ['premium', [450, 500]]]);
const oversizedPrices = new Map([['180', [850, 900]], ['220', catalogTypes['oversized-tee'].slice(3)]]);

export function prepareManifest(value) {
  fields(value, ['products']);
  if (!Array.isArray(value.products) || value.products.length > 500) fail('Expected up to 500 product entries');
  const keys = new Set();
  const slugs = new Set();
  return value.products.map(entry => {
    fields(entry, ['approval', 'catalogKey', 'slug', 'productType', 'designKey', 'designName', 'designKind', 'name', 'description', 'material', 'priceType', 'price', 'priceMax', 'image', 'imageAlt', 'gallery', 'variants', 'customizable', 'inStock', 'isActive', 'upcoming', 'collectionTags', 'displayOrder', 'featured', 'favorite', 'publishedAt']);
    if (entry.approval !== 'approved') fail('Every imported entry must be approved');
    if (!Object.hasOwn(catalogTypes, entry.productType)) fail('Invalid product type');
    if (entry.productType !== publicProductType(entry.productType)) fail('Use the tote product type with quality choices on its variants');
    const [category, , priceType, price, priceMax] = catalogTypes[entry.productType];
    const basePrice = withDefaultPrice(entry, price === undefined ? null : pricing({ priceType, price, priceMax }));
    if (!basePrice) fail('Set the product price');
    if (entry.productType === 'polo-tee' && basePrice.priceType !== 'starting') fail('Polos use a starting price');
    const fixedPrice = priceType === 'fixed' ? price ?? basePrice.price : null;
    if (priceType === 'fixed' && (basePrice.priceType !== 'fixed' || basePrice.price !== fixedPrice)) fail('Use the required fixed price for this product');
    const catalogKey = key(entry.catalogKey, 'catalog key');
    const slug = key(entry.slug, 'slug');
    if (keys.has(catalogKey) || slugs.has(slug)) fail('Duplicate catalog key or slug');
    keys.add(catalogKey); slugs.add(slug);
    if (!['original', 'showcase', 'custom-base'].includes(entry.designKind)) fail('Invalid design classification');
    if (entry.productType === 'badge' && (entry.designKind !== 'original' || entry.customizable !== false || entry.priceType !== 'fixed')) fail('Badges require an existing design, an approved fixed price and customization disabled');
    if (entry.productType === 'engraved-bottle' && (entry.upcoming !== true || entry.inStock !== false)) fail('The engraved bottle must be listed as coming soon');
    for (const flag of ['customizable', 'inStock', 'isActive', 'upcoming', 'featured', 'favorite']) if (typeof entry[flag] !== 'boolean') fail(`Set ${flag} explicitly`);
    if (entry.designKind === 'custom-base' && !entry.customizable) fail('A custom product type must allow customization');
    const gallery = entry.gallery ?? [];
    const variants = entry.variants ?? [];
    if (!Array.isArray(gallery) || gallery.length > 12 || !Array.isArray(variants) || variants.length > 100) fail('Too many gallery images or variants');
    if (requiresOptions(entry.productType) && entry.inStock && !variants.length) fail('Confirm at least one supported combination before enabling this product');
    const variantKeys = new Set();
    const combos = new Set();
    const publishedAt = entry.publishedAt ? new Date(entry.publishedAt) : null;
    if (publishedAt && !Number.isFinite(publishedAt.getTime())) fail('Invalid publish date');
    const product = { catalogKey, category, productType: entry.productType, designKind: entry.designKind, seo: { slug },
      designKey: entry.designKind === 'custom-base' ? '' : key(entry.designKey, 'design key'),
      designName: text(entry.designName, 'design name', 100, entry.designKind !== 'custom-base'),
      name: text(entry.name, 'name', 100), description: text(entry.description, 'description', 1000), material: text(entry.material, 'material', 200, false),
      image: image(entry.image), imageAlt: text(entry.imageAlt, 'image description', 200),
      gallery: gallery.map(asset => { fields(asset, ['src', 'alt']); return { src: image(asset.src), alt: text(asset.alt, 'image description', 200) }; }),
      variants: variants.map(variant => {
        fields(variant, ['key', ...optionKeys, 'priceType', 'price', 'priceMax']);
        const variantKey = key(variant.key, 'variant key');
        const options = Object.fromEntries(optionKeys.map(name => [name, text(variant[name], name, 60, false)]));
        const combination = JSON.stringify(options);
        if (variantKeys.has(variantKey) || combos.has(combination) || !Object.values(options).some(Boolean)) fail('Duplicate or empty option combination');
        variantKeys.add(variantKey); combos.add(combination);
        if (apparelTypes.includes(entry.productType) && (!options.size || !options.color)) fail('Confirm a size and colour for this combination');
        if (apparelTypes.includes(entry.productType) && options.fit) fail('Set the fit through the apparel product type');
        if (entry.productType === 'tote' && (!options.quality || !options.color)) fail('Confirm a tote quality and colour for each combination');
        if (entry.productType === 'oversized-tee' && !['180', '220'].includes(options.gsm)) fail('Oversized tees must use an approved GSM');
        if (entry.productType === 'polo-tee' && (!poloFabrics.includes(options.fabric) || !/^\d{2,3}$/u.test(options.gsm))) fail('Confirm the polo fabric and GSM combination');
        const range = entry.productType === 'tote' ? totePrices.get(options.quality.toLowerCase()) : entry.productType === 'oversized-tee' ? oversizedPrices.get(options.gsm) : undefined;
        const variantPrice = withDefaultPrice(variant, range ? { priceType: 'range', price: range[0], priceMax: range[1] } : null);
        if (entry.productType === 'tote' && !range) fail('Choose Regular cotton or Premium cotton');
        if (range && variantPrice.priceType !== 'range') fail('Use an indicative price range for this combination');
        if (entry.productType === 'polo-tee' && variantPrice && variantPrice.priceType !== 'starting') fail('Polos use starting prices for each priced combination');
        if (priceType === 'fixed' && variantPrice && (variantPrice.priceType !== 'fixed' || variantPrice.price !== fixedPrice)) fail('Keep the same fixed price across combinations');
        return { key: variantKey, ...options, ...variantPrice };
      }),
      ...basePrice, deliveryRule: entry.productType === 'large-poster' ? 'kolkata' : 'india', publishedAt,
      collectionTags: Array.isArray(entry.collectionTags) && entry.collectionTags.length <= 12 ? [...new Set(entry.collectionTags.map(tag => key(tag, 'collection tag')))].filter(tag => tag !== 'premium') : fail('Choose up to 12 collection tags'),
      displayOrder: integer(entry.displayOrder ?? 100, 'display order', 0, 10000),
      customizable: entry.customizable, inStock: entry.inStock, isActive: entry.isActive, upcoming: entry.upcoming, featured: entry.featured, favorite: entry.favorite };
    if (entry.priceType === undefined && ['tote', 'oversized-tee'].includes(entry.productType) && product.variants.length) {
      product.price = Math.min(...product.variants.map(variant => variant.price));
      product.priceMax = Math.max(...product.variants.map(variant => variant.priceMax));
    }
    return product;
  });
}
