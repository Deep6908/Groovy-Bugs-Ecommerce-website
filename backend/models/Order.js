import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';

/**
 * @module models/Order
 * @description Mongoose schema for Orders. Supports both authenticated and guest
 * WhatsApp orders. All fields from WhatsApp flow are optional/defaulted to avoid
 * validation failures blocking the customer order path.
 */

// ─── Order Item ───────────────────────────────────────────────────────────────
const orderItemSchema = new mongoose.Schema({
  // Optional ref — WhatsApp orders may not have a DB product ID
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: false,
    default: null
  },
  name: {
    type: String,
    required: true
  },
  // Not required: some products (posters) might have no image URL at order time
  image: {
    type: String,
    default: ''
  },
  quantity: {
    type: Number,
    required: true,
    min: [1, 'Quantity must be at least 1']
  },
  size: String,
  price: {
    type: Number,
    min: [0, 'Price cannot be negative']
  },
  options: { size: String, fit: String, color: String, fabric: String, gsm: String, quality: String },
  variantId: String,
  mode: String,
  printText: String,
  preferredColor: String,
  references: [String],
  productType: String,
  designName: String,
  designKey: String,
  material: String,
  deliveryRule: String,
  priceMax: Number,
  totalPriceMax: Number,
  customization: { type: String, maxlength: 500 },
  priceType: { type: String, enum: ['fixed', 'starting', 'range', 'quote'] },
  pricingBasis: String,
  totalPrice: {
    type: Number,
    min: [0, 'Total price cannot be negative'],
    default: 0
  }
});

// ─── Shipping Address ─────────────────────────────────────────────────────────
const shippingAddressSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  addressLine1: {
    type: String,
    required: true,
    trim: true
  },
  addressLine2: {
    type: String,
    trim: true,
    default: ''
  },
  city: {
    type: String,
    required: true,
    trim: true
  },
  state: {
    type: String,
    required: true,
    trim: true
  },
  postalCode: {
    type: String,
    required: true,
    trim: true
  },
  // Not required: defaults to India so WhatsApp orders don't fail if country isn't sent
  country: {
    type: String,
    default: 'India',
    trim: true
  },
  phone: {
    type: String,
    required: true,
    trim: true
  }
}, { _id: false });

// ─── Status History ───────────────────────────────────────────────────────────
const statusHistorySchema = new mongoose.Schema({
  status: String,
  timestamp: { type: Date, default: Date.now },
  note: String,
  actor: String
}, { _id: false });

// ─── Order ────────────────────────────────────────────────────────────────────
const orderSchema = new mongoose.Schema({
  contractVersion: Number,
  idempotencyScope: { type: String, select: false },
  idempotencyKey: { type: String, select: false },
  contentHash: { type: String, select: false },
  guestAccessHash: { type: String, select: false },
  guestClaim: { type: new mongoose.Schema({ hash: String, expiresAt: Date, issuedBy: String }, { _id: false }), select: false },
  contact: { name: String, phone: String, preferredMethod: String },
  delivery: { city: String, state: String, postalCode: String, address: String },
  pricing: { currency: { type: String, enum: ['INR'] }, indicativeSubtotal: Number, indicativeSubtotalMax: Number, hasQuotation: Boolean, finalPrice: { type: String, enum: ['to_be_confirmed'] }, shipping: { type: String, enum: ['to_be_confirmed'] } },
  requestStatus: { type: String, enum: ['submitted', 'contacted', 'confirmed', 'declined', 'cancelled'] },
  ownerEmailStatus: { type: String, enum: ['pending', 'accepted', 'failed', 'unknown'] },
  ownerEmailAttemptedAt: { type: Date, select: false },
  notification: {
    status: { type: String, enum: ['unconfigured', 'pending', 'processing', 'accepted', 'delivered', 'failed', 'unknown'] },
    attempts: { type: Number, default: 0 },
    attemptId: String, attemptedAt: Date, nextAttemptAt: Date,
    retryable: { type: Boolean, default: false },
    code: String, providerMessageId: { type: String, select: false },
    history: [{ status: String, timestamp: Date, actor: String, code: String }]
  },
  orderNumber: {
    type: String,
    unique: true,
    required: true
  },
  // Clerk userId — null for guest WhatsApp orders
  userId: {
    type: String,
    default: null
  },
  // Guest identifier for unauthenticated WhatsApp orders
  guestId: {
    type: String,
    default: null
  },
  // Order channel
  source: {
    type: String,
    enum: ['whatsapp', 'checkout'],
    default: 'whatsapp'
  },
  // Not required — guests don't have an email
  userEmail: {
    type: String,
    required: false,
    default: '',
    trim: true,
    lowercase: true
  },
  items: [orderItemSchema],
  shippingAddress: {
    type: shippingAddressSchema,
    required: function() { return this.contractVersion !== 2; }
  },
  billingAddress: {
    type: shippingAddressSchema,
    required: false
  },
  subtotal: {
    type: Number,
    required: function() { return this.contractVersion !== 2; },
    min: [0, 'Subtotal cannot be negative']
  },
  shippingCost: {
    type: Number,
    default: function() { return this.contractVersion === 2 ? undefined : 0; }
  },
  tax: {
    type: Number,
    default: function() { return this.contractVersion === 2 ? undefined : 0; }
  },
  totalAmount: {
    type: Number,
    required: function() { return this.contractVersion !== 2; },
    min: [0, 'Total amount cannot be negative']
  },
  // Payment method defaults to cod for WhatsApp orders
  paymentMethod: {
    type: String,
    enum: ['cod', 'upi', 'card', 'netbanking', 'wallet', 'other'],
    default: function() { return this.contractVersion === 2 ? undefined : 'cod'; }
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded'],
    default: function() { return this.contractVersion === 2 ? undefined : 'pending'; }
  },
  orderStatus: {
    type: String,
    enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'],
    default: function() { return this.contractVersion === 2 ? undefined : 'pending'; }
  },
  specialInstructions: {
    type: String,
    default: '',
    maxlength: [1000, 'Special instructions cannot exceed 1000 characters']
  },
  trackingNumber: String,
  estimatedDelivery: Date,
  statusHistory: [statusHistorySchema],
  notes: { type: String, default: '' }
}, {
  timestamps: true
});

// ─── Pre-validate: Generate GRV-YYYY-NNNNN order number ──────────────────────────
orderSchema.pre('validate', function (next) {
  if (this.isNew && !this.orderNumber) {
    const year   = new Date().getFullYear();
    const random = randomBytes(12).toString('hex').toUpperCase();
    this.orderNumber = `GRV-${year}-${random}`;
  }
  next();
});

// ─── Pre-save: Append to status history on status change ─────────────────────
orderSchema.pre('save', function (next) {
  if (this.isModified('orderStatus') && !this.isNew) {
    this.statusHistory.push({ status: this.orderStatus, timestamp: new Date() });
  }
  next();
});

orderSchema.index({ idempotencyScope: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { contractVersion: 2 }, name: 'request_idempotency_v2' });
orderSchema.index({ createdAt: -1, _id: -1 });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ requestStatus: 1, createdAt: -1 });
orderSchema.index({ 'notification.status': 1, createdAt: -1 });
export default mongoose.model('Order', orderSchema);
