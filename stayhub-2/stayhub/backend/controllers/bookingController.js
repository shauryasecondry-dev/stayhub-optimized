const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const { Listing } = require("../models");
const { fail } = require("../utils/http");

const DAY = 24 * 60 * 60 * 1000;

function parseDateOnly(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw fail(400, `${label} must be a valid date`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw fail(400, `${label} must be a valid date`);
  }
  return date;
}

exports.getMyBookings = async (req, res) => {
  const bookings = await Booking.find({ guest: req.user.id }).sort({ createdAt: -1 }).lean();
  res.json(bookings);
};

exports.createBooking = async (req, res) => {
  const body = req.body || {};
  const { listingId, checkIn: checkInInput, checkOut: checkOutInput } = body;
  if (!mongoose.isValidObjectId(listingId)) throw fail(400, "Choose a valid stay");
  const checkIn = parseDateOnly(checkInInput, "Check-in date");
  const checkOut = parseDateOnly(checkOutInput, "Check-out date");
  const guests = Number(body.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) throw fail(400, "Guests must be between 1 and 20");
  if (checkIn.getTime() < Date.parse(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z")) {
    throw fail(400, "Check-in cannot be in the past");
  }
  if (checkOut <= checkIn) throw fail(400, "Check-out must be after check-in");
  const totalNights = (checkOut - checkIn) / DAY;
  if (totalNights > 365) throw fail(400, "A booking cannot exceed 365 nights");

  const listing = await Listing.findById(listingId).lean();
  if (!listing) throw fail(404, "Stay not found");
  if (listing.owner && String(listing.owner) === req.user.id) throw fail(403, "You cannot book your own stay");

  // A stay is unavailable when an existing confirmed reservation overlaps
  // the requested interval. Check-out on the same day as another check-in is allowed.
  const conflict = await Booking.exists({
    listing: listing._id,
    status: "confirmed",
    checkIn: { $lt: checkOut },
    checkOut: { $gt: checkIn }
  });
  if (conflict) throw fail(409, "These dates are no longer available. Please choose different dates.");

  const booking = await Booking.create({
    listing: listing._id,
    guest: req.user.id,
    guestUsername: req.user.username,
    listingTitle: listing.title,
    listingLocation: `${listing.location}, ${listing.country}`,
    listingImage: listing.image,
    checkIn,
    checkOut,
    guests,
    pricePerNight: listing.price,
    totalNights,
    totalPrice: listing.price * totalNights,
    status: "confirmed"
  });
  res.status(201).json(booking);
};

exports.cancelBooking = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(400, "Invalid booking ID");
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw fail(404, "Booking not found");
  if (String(booking.guest) !== req.user.id && req.user.role !== "admin") {
    throw fail(403, "You cannot cancel this booking");
  }
  if (booking.status === "cancelled") throw fail(400, "This booking is already cancelled");
  booking.status = "cancelled";
  await booking.save();
  res.json(booking);
};
