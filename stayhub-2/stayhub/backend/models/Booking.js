const { Schema, model } = require("mongoose");

const bookingSchema = new Schema({
  listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
  guest: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  guestUsername: { type: String, required: true, trim: true },
  listingTitle: { type: String, required: true, trim: true },
  listingLocation: { type: String, required: true, trim: true },
  listingImage: { type: String, required: true },
  checkIn: { type: Date, required: true },
  checkOut: { type: Date, required: true },
  guests: { type: Number, required: true, min: 1, max: 20 },
  pricePerNight: { type: Number, required: true, min: 1 },
  totalNights: { type: Number, required: true, min: 1 },
  totalPrice: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ["confirmed", "cancelled"], default: "confirmed", index: true }
}, { timestamps: true });

bookingSchema.index({ listing: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ guest: 1, createdAt: -1 });

module.exports = model("Booking", bookingSchema);
