import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";

const today = () => new Date().toISOString().slice(0, 10);

export default function DetailPage() {
  const { id } = useParams();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState("");
  const [bookingMessage, setBookingMessage] = useState("");
  const [bookingBusy, setBookingBusy] = useState(false);
  const [booking, setBooking] = useState({ checkIn: "", checkOut: "", guests: 1 });
  const [review, setReview] = useState({ rating: 5, comment: "" });
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    api(`/listings/${id}`).then(setListing).catch(e => setError(e.message));
  }, [id]);

  const nights = useMemo(() => {
    if (!booking.checkIn || !booking.checkOut) return 0;
    const value = (Date.parse(`${booking.checkOut}T00:00:00Z`) - Date.parse(`${booking.checkIn}T00:00:00Z`)) / 86400000;
    return Number.isFinite(value) && value > 0 ? value : 0;
  }, [booking.checkIn, booking.checkOut]);

  async function remove() {
    if (!confirm("Delete this stay?")) return;
    try { await api(`/listings/${id}`, { method: "DELETE", token: user.token }); navigate("/"); }
    catch (e) { setError(e.message); }
  }

  async function makeBooking(e) {
    e.preventDefault();
    setError("");
    setBookingMessage("");
    setBookingBusy(true);
    try {
      const created = await api("/bookings", {
        method: "POST",
        token: user.token,
        body: JSON.stringify({ listingId: id, ...booking, guests: Number(booking.guests) })
      });
      setBookingMessage(`Your stay is confirmed! Booking reference: ${created._id}`);
      setBooking({ checkIn: "", checkOut: "", guests: 1 });
    } catch (e) { setError(e.message); }
    finally { setBookingBusy(false); }
  }

  async function postReview(e) {
    e.preventDefault();
    try {
      const data = await api(`/listings/${id}/reviews`, { method: "POST", token: user.token, body: JSON.stringify(review) });
      setListing(data);
      setReview({ rating: 5, comment: "" });
    } catch (e) { setError(e.message); }
  }

  async function deleteReview(reviewId) {
    try { setListing(await api(`/listings/${id}/reviews/${reviewId}`, { method: "DELETE", token: user.token })); }
    catch (e) { setError(e.message); }
  }

  if (error && !listing) return <p className="error-message">{error}</p>;
  if (!listing) return <p className="loading">Loading stay…</p>;
  const owner = listing.owner && user && String(listing.owner) === user.id;
  const canManage = owner || user?.role === "admin";

  return <article className="detail-page">
    <Link to="/" className="back-link">← Back to stays</Link>
    <div className="detail-grid">
      <img className="detail-image" src={listing.image} alt={listing.title}/>
      <div className="detail-copy">
        <span className="eyebrow">{listing.category} · {listing.country}</span>
        <h1>{listing.title}</h1>
        <p className="detail-location">⌖ {listing.location}, {listing.country}</p>
        <p>{listing.description}</p>
        <div className="detail-price">₹{Number(listing.price).toLocaleString("en-IN")} <small>/ night</small></div>
        {canManage && <div className="owner-actions"><Link className="secondary-button" to={`/listings/${id}/edit`}>Edit stay</Link><button className="danger-button" onClick={remove}>Delete stay</button></div>}
      </div>
    </div>

    {!canManage && <section className="booking-panel">
      <div className="booking-heading"><span className="eyebrow">PLAN YOUR GETAWAY</span><h2>Reserve this stay</h2><p>₹{Number(listing.price).toLocaleString("en-IN")} per night · No payment required</p></div>
      {user ? <form className="booking-form" onSubmit={makeBooking}>
        <label>Check-in<input type="date" min={today()} required value={booking.checkIn} onChange={e => setBooking({ ...booking, checkIn: e.target.value })}/></label>
        <label>Check-out<input type="date" min={booking.checkIn || today()} required value={booking.checkOut} onChange={e => setBooking({ ...booking, checkOut: e.target.value })}/></label>
        <label>Guests<select value={booking.guests} onChange={e => setBooking({ ...booking, guests: Number(e.target.value) })}>{Array.from({ length: 20 }, (_, i) => i + 1).map(n => <option value={n} key={n}>{n} {n === 1 ? "guest" : "guests"}</option>)}</select></label>
        {nights > 0 && <div className="booking-total"><span>{nights} {nights === 1 ? "night" : "nights"} × ₹{Number(listing.price).toLocaleString("en-IN")}</span><strong>₹{(nights * Number(listing.price)).toLocaleString("en-IN")}</strong></div>}
        <button className="primary-button" disabled={bookingBusy || !nights}>{bookingBusy ? "Confirming…" : "Confirm reservation"}</button>
      </form> : <p><Link to="/login">Log in</Link> to reserve this stay.</p>}
      {bookingMessage && <p className="success-message">{bookingMessage} <Link to="/profile">View your bookings</Link>.</p>}
      {error && <p className="error-message">{error}</p>}
    </section>}

    <section className="reviews">
      <div><span className="eyebrow">GUEST NOTES</span><h2>Reviews ({listing.reviews.length})</h2></div>
      {listing.reviews.map(r => <div className="review" key={r._id}><strong>{r.author}</strong><span>{"★".repeat(r.rating)}{"☆".repeat(5-r.rating)}</span><p>{r.comment}</p>{user && (user.username === r.author || user.role === "admin") && <button className="link-button" onClick={() => deleteReview(r._id)}>Delete review</button>}</div>)}
      {user ? <form className="review-form" onSubmit={postReview}><h3>Leave a review</h3><select value={review.rating} onChange={e => setReview({ ...review, rating: Number(e.target.value) })}>{[5,4,3,2,1].map(n => <option value={n} key={n}>{n} stars</option>)}</select><textarea required minLength="2" placeholder="Share your experience" value={review.comment} onChange={e => setReview({ ...review, comment: e.target.value })}/><button className="primary-button">Post review</button></form> : <p><Link to="/login">Log in</Link> to leave a review.</p>}
      {error && !bookingMessage && <p className="error-message">{error}</p>}
    </section>
  </article>;
}
