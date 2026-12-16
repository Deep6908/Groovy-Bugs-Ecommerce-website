import express from 'express';
import Product from '../models/Product.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { fields, text, objectId, pageQuery, literalRegex, fail, asyncRoute } from '../lib/validation.js';
import { publicAvailability } from '../services/requestContract.js';
import { catalogTypes, customizableCatalog, optionKeys, publicCatalog, requiresOptions } from '../services/catalog.js';
import { posterTypes, publicProductType, toteTypes } from '../../shared/catalogTypes.js';
import { canCustomizeProduct, customRequestOnly, madeToOrderTypes, requestUnitPrice } from '../../shared/requestPricing.js';
const router = express.Router();
const categories = ['Posters', 'Tees', 'Tote Bags', 'Accessories', 'Pouch Bags', 'Crop Tops'];
const mutationFields = ['name', 'description', 'price', 'priceType', 'category', 'image', 'featured', 'inStock', 'isActive', 'upcoming', 'customizable', 'sizes'];
function productInput(body, partial) {
  fields(body, mutationFields);
  const value = {};
  for (const key of ['name', 'description', 'category', 'image']) if (!partial || key in body) value[key] = text(body[key], key, key === 'description' ? 1000 : 200);
  if (value.category && !categories.includes(value.category)) fail('Invalid category');
  if (value.image && (!/^\/images\/[\w./ -]+$/u.test(value.image) || value.image.includes('..'))) fail('Use a public catalog image path');
  if (!partial || 'price' in body) { if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0 || body.price > 1000000) fail('Invalid price'); value.price = body.price; }
  if ('priceType' in body) { if (!['starting', 'fixed'].includes(body.priceType)) fail('Invalid price type'); value.priceType = body.priceType; }
  for (const key of ['featured', 'inStock', 'isActive', 'upcoming', 'customizable']) if (key in body) {
    if (typeof body[key] !== 'boolean') fail(`Invalid ${key}`); value[key] = body[key];
  }
  if ('sizes' in body) {
    if (!Array.isArray(body.sizes) || body.sizes.length > 20) fail('Invalid sizes');
    const seen = new Set(); value.sizes = body.sizes.map(entry => {
      fields(entry, ['size', 'price']); const size = text(entry.size, 'size', 40);
      if (seen.has(size)) fail('Duplicate size'); seen.add(size);
      if (typeof entry.price !== 'number' || !Number.isFinite(entry.price) || entry.price < 0 || entry.price > 1000000) fail('Invalid variant price');
      return { size, price: entry.price };
    });
  }
  if (!Object.keys(value).length) fail('No product changes supplied');
  return value;
}
const browseOnly = { designKind: { $ne: 'custom-base' } };
const posterBrowsePlacements = new Set(['designs', 'original', 'favorites', 'new']);
const publicPrice = product => {
  const price = requestUnitPrice(product, customRequestOnly(product) && canCustomizeProduct(product));
  return price ? { ...product, ...price } : product;
};
const displayedCatalogPrice = { $switch: {
  branches: madeToOrderTypes.map(productType => ({
    case: { $eq: ['$productType', productType] },
    then: { $cond: [
      { $and: [{ $ne: [{ $ifNull: ['$inStock', false] }, true] }, { $ne: ['$customizable', false] }, { $ne: ['$upcoming', true] }] },
      requestUnitPrice({ productType }, true).price,
      requestUnitPrice({ productType }, false).price,
    ] },
  })),
  default: '$price',
} };
function catalogScope({ category, type }) {
  const filter = {};
  if (category) {
    const name = text(category, 'category', 40);
    if (name !== 'Apparel' && !categories.includes(name)) fail('Invalid category');
    filter.category = name === 'Apparel' ? { $in: ['Tees', 'Crop Tops'] } : name;
  }
  if (type) {
    if (!Object.hasOwn(catalogTypes, type)) fail('Invalid product type');
    filter.productType = publicProductType(type) === 'tote' ? { $in: toteTypes } : type;
  }
  return filter;
}
router.get('/', asyncRoute(async (req, res) => {
  const { page, limit, skip } = pageQuery(req.query, ['category', 'featured', 'search', 'sort', 'order', 'minPrice', 'maxPrice', 'type', 'tag', 'customizable', 'color', 'fabric', 'gsm', 'quality', 'showcase', 'placement', 'groupPosterDesigns']);
  const filter = { ...(req.query.showcase === 'true' ? publicCatalog : publicAvailability), ...catalogScope(req.query) };
  if (req.query.featured) { if (!['true', 'false'].includes(req.query.featured)) fail('Invalid featured'); filter.featured = req.query.featured === 'true'; }
  if (req.query.search) {
    const search = literalRegex(text(req.query.search, 'search', 100));
    filter.$and = [{ $or: [{ name: search }, { designName: search }] }];
  }
  if (req.query.tag && req.query.tag !== 'premium') filter.collectionTags = text(req.query.tag, 'collection', 60);
  for (const key of ['minPrice', 'maxPrice']) if (req.query[key] !== undefined) {
    const amount = Number(req.query[key]);
    if (!Number.isFinite(amount) || amount < 0) fail('Invalid price filter');
    filter.priceType = { $ne: 'quote' };
    (filter.$and ||= []).push({ $expr: { [key === 'minPrice' ? '$gte' : '$lte']: [displayedCatalogPrice, amount] } });
  }
  if (req.query.customizable === 'true' || req.query.placement === 'custom') {
    delete filter.inStock;
    (filter.$and ||= []).push(customizableCatalog);
  }
  const options = {};
  for (const key of optionKeys.filter(key => ['color', 'fabric', 'gsm', 'quality'].includes(key))) if (req.query[key]) options[key] = text(req.query[key], key, 60);
  if (Object.keys(options).length) filter.variants = { $elemMatch: options };
  if (req.query.placement === 'favorites') Object.assign(filter, browseOnly, { favorite: true });
  else if (req.query.placement === 'new') Object.assign(filter, browseOnly, { publishedAt: { $gte: new Date(Date.now() - 60 * 86400000), $lte: new Date() } });
  else if (req.query.placement === 'designs') Object.assign(filter, browseOnly);
  else if (req.query.placement === 'original') filter.designKind = 'original';
  else if (req.query.placement === 'custom') filter.designKind = 'custom-base';
  const sort = req.query.sort || 'createdAt'; if (!['name', 'price', 'createdAt', 'rating'].includes(sort)) fail('Invalid sort');
  if (req.query.order && !['asc', 'desc'].includes(req.query.order)) fail('Invalid order');
  const sorting = req.query.placement === 'new' ? { publishedAt: -1, _id: 1 } : req.query.sort ? { [sort === 'rating' ? 'rating.average' : sort]: req.query.order === 'asc' ? 1 : -1, _id: 1 } : { displayOrder: 1, createdAt: -1, _id: 1 };
  if (posterBrowsePlacements.has(req.query.placement) || req.query.groupPosterDesigns === 'true') {
    // Group before counting and paging. Other categories retain independent listings.
    const [result] = await Product.aggregate([
      { $match: filter },
      { $project: { reviews: 0 } },
      { $sort: { inStock: -1, upcoming: 1, price: 1, _id: 1 } },
      { $group: { _id: { $cond: [
        { $and: [{ $in: ['$productType', posterTypes] }, { $ne: [{ $ifNull: ['$designKey', ''] }, ''] }] },
        { posterDesign: '$designKey' }, '$_id',
      ] }, product: { $first: '$$ROOT' } } },
      { $replaceWith: '$product' },
      { $facet: { products: [{ $sort: sorting }, { $skip: skip }, { $limit: limit }], count: [{ $count: 'total' }] } },
    ]);
    const total = result.count[0]?.total ?? 0;
    return res.json({ products: result.products.map(publicPrice), pagination: { currentPage: page, totalPages: Math.ceil(total / limit), totalProducts: total } });
  }
  const [products, total] = await Promise.all([Product.find(filter).select('-reviews').sort(sorting).skip(skip).limit(limit).lean(), Product.countDocuments(filter)]);
  res.json({ products: products.map(publicPrice), pagination: { currentPage: page, totalPages: Math.ceil(total / limit), totalProducts: total } });
}));
router.get('/featured', asyncRoute(async (req, res) => res.json((await Product.find({ ...publicAvailability, ...browseOnly, featured: true }).select('-reviews').sort({ displayOrder: 1, _id: 1 }).limit(10).lean()).map(publicPrice))));
router.get('/facets', asyncRoute(async (req, res) => {
  fields(req.query, ['category', 'type']);
  const { category, type } = req.query;
  const scope = catalogScope(req.query);
  const query = { ...publicCatalog, ...browseOnly, ...scope };
  const byCategory = { ...publicCatalog, ...browseOnly, ...catalogScope({ category }) };
  const paths = { type: 'productType', tag: 'collectionTags', color: 'variants.color', fabric: 'variants.fabric', gsm: 'variants.gsm', quality: 'variants.quality' };
  const [values, customizable] = await Promise.all([
    Promise.all(Object.entries(paths).map(async ([key, path]) => [key, (await Product.distinct(path, key === 'type' ? byCategory : query)).filter(Boolean).sort()])),
    Product.exists({ ...browseOnly, ...scope, isActive: { $ne: false }, $and: [customizableCatalog] }),
  ]);
  const facets = Object.fromEntries(values);
  facets.type = [...new Set(facets.type.map(publicProductType))];
  facets.tag = facets.tag.filter(tag => tag !== 'premium');
  res.json({ ...facets, customizable: Boolean(customizable), scope: { category: category || '', type: type || '' } });
}));
router.get('/category/:category', asyncRoute(async (req, res) => {
  if (!categories.includes(req.params.category)) fail('Invalid category');
  res.json((await Product.find({ ...publicAvailability, category: req.params.category }).select('-reviews').limit(100).lean()).map(publicPrice));
}));
router.get('/admin/all', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { page, limit, skip } = pageQuery(req.query, ['search', 'category', 'availability']);
  const filter = {};
  if (req.query.category) {
    if (!categories.includes(req.query.category)) fail('Invalid category');
    filter.category = req.query.category;
  }
  if (req.query.search) {
    const search = literalRegex(text(req.query.search, 'search', 100));
    filter.$or = ['name', 'designName', 'catalogKey', 'seo.slug'].map(field => ({ [field]: search }));
  }
  const availability = {
    available: publicAvailability,
    unavailable: { isActive: { $ne: false }, upcoming: { $ne: true }, inStock: { $ne: true } },
    upcoming: { isActive: { $ne: false }, upcoming: true },
    disabled: { isActive: false },
  };
  if (req.query.availability) {
    if (typeof req.query.availability !== 'string' || !Object.hasOwn(availability, req.query.availability)) fail('Invalid availability');
    Object.assign(filter, availability[req.query.availability]);
  }
  const [products, total] = await Promise.all([Product.find(filter).select('-reviews').sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(), Product.countDocuments(filter)]);
  res.json({ products, pagination: { currentPage: page, totalPages: Math.ceil(total / limit), totalProducts: total } });
}));
router.get('/:id', asyncRoute(async (req, res) => {
  const value = req.params.id;
  const filter = /^[a-f0-9]{24}$/iu.test(value) ? { _id: value } : { 'seo.slug': text(value, 'product slug', 120) };
  const product = await Product.findOne({ ...publicCatalog, ...filter }).select('-reviews').lean();
  if (!product) fail('Product unavailable', 404);
  if (product.designKey && posterTypes.includes(product.productType)) {
    const siblings = await Product.find({ ...publicCatalog, ...browseOnly, upcoming: { $ne: true }, designKey: product.designKey,
      productType: { $in: posterTypes.filter(type => type !== product.productType) } }).select('-reviews').sort({ displayOrder: 1, _id: 1 }).limit(1).lean();
    const posterFormats = [product, ...siblings].sort((left, right) => posterTypes.indexOf(left.productType) - posterTypes.indexOf(right.productType));
    return res.json({ ...publicPrice(product), posterFormats: posterFormats.map(publicPrice) });
  }
  res.json(publicPrice(product));
}));
router.post('/', requireAuth, requireAdmin, asyncRoute(async (req, res) => res.status(201).json({ product: await Product.create(productInput(req.body, false)) })));
router.put('/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const id = objectId(req.params.id);
  const product = await Product.findOneAndUpdate({ _id: id, productType: { $exists: false } }, { $set: productInput(req.body, true) }, { new: true, runValidators: true });
  if (!product) fail('Legacy product not found. Use the approved catalog import for curated entries.', 404); res.json({ product });
}));
router.patch('/:id/stock', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  fields(req.body, ['inStock']); if (typeof req.body.inStock !== 'boolean') fail('Supply desired availability');
  const id = objectId(req.params.id);
  const eligibility = req.body.inStock ? { isActive: { $ne: false }, upcoming: { $ne: true }, $or: [{ productType: { $nin: Object.keys(catalogTypes).filter(requiresOptions) } }, { 'variants.0': { $exists: true } }] } : {};
  const product = await Product.findOneAndUpdate({ _id: id, ...eligibility }, { $set: { inStock: req.body.inStock } }, { new: true, runValidators: true });
  if (!product) {
    if (await Product.exists({ _id: id })) fail('Enable this product through an approved catalog entry with valid options and availability', 409);
    fail('Product not found', 404);
  }
  res.json({ productId: product._id, inStock: product.inStock, isActive: product.isActive, upcoming: product.upcoming });
}));
router.delete('/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  fields(req.body || {}, []);
  const product = await Product.findByIdAndUpdate(objectId(req.params.id), { $set: { isActive: false, inStock: false } }, { new: true });
  if (!product) fail('Product not found', 404); res.json({ success: true });
}));
export default router;
