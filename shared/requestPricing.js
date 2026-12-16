const prices = {
  'a4-poster': { stock: 50, custom: 60 },
  'large-poster': { stock: 75, custom: 75 },
  'mdf-keychain': { stock: 60, custom: 75 },
};

export const madeToOrderTypes = Object.keys(prices);
export const canCustomizeProduct = product => product.isActive !== false && !product.upcoming &&
  product.customizable !== false && product.productType !== 'badge' &&
  (product.inStock === true || Object.hasOwn(prices, product.productType));

export const customRequestOnly = product => product.productType === 'large-poster' ||
  (product.inStock !== true && canCustomizeProduct(product));

export const minimumRequestQuantity = (product, custom) =>
  custom && Object.hasOwn(prices, product.productType) ? 2 : 1;

export function requestUnitPrice(product, custom) {
  if (!Object.hasOwn(prices, product.productType)) return null;
  return { price: prices[product.productType][custom ? 'custom' : 'stock'], priceType: 'fixed', priceMax: undefined };
}
