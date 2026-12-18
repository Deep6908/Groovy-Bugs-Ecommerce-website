export const catalogTypes = {
  tote: ['Tote Bags', 'Tote Bags', 'range', 350, 500],
  'standard-tote': ['Tote Bags', 'Tote Bags'],
  'premium-tote': ['Tote Bags', 'Tote Bags'],
  'oversized-tee': ['Tees', 'Oversized T-shirts', 'range', 850, 1000],
  'regular-tee': ['Tees', 'Regular Fit T-shirts', 'range', 700, 750],
  'crop-top': ['Crop Tops', 'Crop Tops', 'range', 650, 700],
  'polo-tee': ['Tees', 'Polos', 'starting'],
  'a4-poster': ['Posters', 'A4 Posters', 'fixed', 50],
  'large-poster': ['Posters', '13 × 19-inch Posters', 'fixed', 75],
  pouch: ['Pouch Bags', 'Pouches', 'range', 170, 200],
  badge: ['Accessories', 'Badges', 'fixed'],
  'mdf-keychain': ['Accessories', 'MDF Keychains', 'fixed', 60],
  'metal-keychain': ['Accessories', 'Metal Chains', 'fixed', 300],
  'wooden-keychain': ['Accessories', 'Wooden Lockets', 'range', 270, 280],
  'engraved-bottle': ['Accessories', 'Wooden Engraved Bottle', 'range', 650, 700],
};

// Keep older records and request snapshots readable under the combined tote category.
export const toteTypes = ['tote', 'standard-tote', 'premium-tote'];
export const publicProductType = type => toteTypes.includes(type) ? 'tote' : type;
export const posterTypes = ['a4-poster', 'large-poster'];
export const apparelTypes = ['oversized-tee', 'regular-tee', 'crop-top', 'polo-tee'];
export const apparelFit = type => ({ 'oversized-tee': 'Oversized Fit', 'regular-tee': 'Regular Fit' })[type];
