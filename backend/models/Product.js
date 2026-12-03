import mongoose from 'mongoose';
import { catalogTypes, priceTypes } from '../services/catalog.js';

/**
 * @module models/Product
 * @description Mongoose schema for store Products. Contains catalog information, 
 * inventory, reviews, and dynamic sizing options. Features auto-slug generation pre-save.
 */
const productSchema = new mongoose.Schema({
  priceType: { type: String, enum: priceTypes, default: 'starting' },
  priceMax: Number,
  productType: { type: String, enum: Object.keys(catalogTypes) },
  catalogKey: String,
  designKey: String,
  designName: String,
  designKind: { type: String, enum: ['original', 'showcase', 'custom-base'] },
  material: String,
  imageAlt: String,
  gallery: [{ _id: false, src: String, alt: String }],
  variants: [{ _id: false, key: String, size: String, fit: String, color: String, fabric: String, gsm: String, quality: String, priceType: { type: String, enum: priceTypes }, price: Number, priceMax: Number }],
  deliveryRule: { type: String, enum: ['india', 'kolkata'] },
  collectionTags: [String],
  displayOrder: Number,
  publishedAt: Date,
  favorite: Boolean,
  customizable: { type: Boolean, default: true },
  upcoming: { type: Boolean, default: false },
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true,
    maxlength: [100, 'Product name cannot exceed 100 characters']
  },
  description: {
    type: String,
    required: [true, 'Product description is required'],
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  price: {
    type: Number,
    required: function() { return this.priceType !== 'quote'; },
    min: [0, 'Price cannot be negative']
  },
  originalPrice: {
    type: Number,
    min: [0, 'Original price cannot be negative']
  },
  category: {
    type: String,
    required: [true, 'Product category is required'],
    enum: ['Posters', 'Tees', 'Tote Bags', 'Accessories', 'Pouch Bags', 'Crop Tops'],
    trim: true
  },
  subcategory: {
    type: String,
    trim: true
  },
  image: {
    type: String,
    required: [true, 'Product image is required']
  },
  images: [{
    type: String
  }],
  featured: {
    type: Boolean,
    default: false
  },
  inStock: {
    type: Boolean,
    default: true
  },
  inventory: {
    type: Number,
    default: 0,
    min: [0, 'Inventory cannot be negative']
  },
  stockQuantity: {
    type: Number,
    default: 0,
    min: [0, 'Stock quantity cannot be negative']
  },
  isActive: {
    type: Boolean,
    default: true
  },
  sizes: [{
    size: String,
    price: Number,
    inventory: Number
  }],
  tags: [{
    type: String,
    trim: true
  }],
  rating: {
    average: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },
    count: {
      type: Number,
      default: 0
    }
  },
  reviews: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5
    },
    comment: String,
    createdAt: {
      type: Date,
      default: Date.now
    }
  }],
  seo: {
    metaTitle: String,
    metaDescription: String,
    slug: {
      type: String,
      unique: true,
      sparse: true
    }
  }
}, {
  timestamps: true
});

// Create indexes for better performance
productSchema.index({ category: 1 });
productSchema.index({ featured: 1 });
productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ 'rating.average': -1 });
productSchema.index({ price: 1 });
productSchema.index({ catalogKey: 1 }, { unique: true, sparse: true });

// Virtual for discounted price
productSchema.virtual('discountPercentage').get(function() {
  if (this.originalPrice && this.originalPrice > this.price) {
    return Math.round(((this.originalPrice - this.price) / this.originalPrice) * 100);
  }
  return 0;
});

// Pre-save middleware to generate slug
productSchema.pre('save', function(next) {
  if (this.isModified('name') && !this.seo?.slug) {
    this.seo = this.seo || {};
    // Bug 20 fix: String.trim() takes no arguments; use regex to strip leading/trailing hyphens.
    this.seo.slug = this.name.toLowerCase()
      .replace(/[^a-z0-9 -]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, ''); // strip leading/trailing hyphens
  }
  next();
});

export default mongoose.model('Product', productSchema);
