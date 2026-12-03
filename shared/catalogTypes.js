export const catalogTypes = {
  tote: ['Tote Bags', 'Tote Bags', 'range', 350, 500],
  'standard-tote': ['Tote Bags', 'Tote Bags'],
  'premium-tote': ['Tote Bags', 'Tote Bags'],
  'oversized-tee': ['Tees', 'Oversized T-Shirts', 'range', 850, 1050],
  'regular-tee': ['Tees', 'Regular Fit T-Shirts', 'range', 700, 750],
  'crop-top': ['Crop Tops', 'Crop Tops', 'range', 600, 650],
  'polo-tee': ['Tees', 'Polo T-Shirts', 'starting'],
  'a4-poster': ['Posters', 'A4 Posters', 'range', 50, 60],
  'large-poster': ['Posters', '13 × 19-inch Posters', 'fixed', 75],
  pouch: ['Pouch Bags', 'Pouches', 'range', 170, 200],
  badge: ['Accessories', 'Badges', 'fixed'],
  'mdf-keychain': ['Accessories', 'MDF Keychains', 'starting', 60],
  'metal-keychain': ['Accessories', 'Metal Chains', 'fixed', 290],
  'wooden-keychain': ['Accessories', 'Wooden Lockets', 'range', 270, 280],
  'engraved-bottle': ['Accessories', 'Wooden Engraved Bottle', 'range', 650, 700],
};

// Keep older records and request snapshots readable under the combined tote category.
export const toteTypes = ['tote', 'standard-tote', 'premium-tote'];
export const publicProductType = type => toteTypes.includes(type) ? 'tote' : type;
export const posterTypes = ['a4-poster', 'large-poster'];
