import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  async function loadBookings() {
    const data = await api("/bookings", { token: user.token });
    setBookings(data);
  }

  useEffect(() => {
    if (user) {
      api("/me", { token: user.token }).then(setProfile).catch(e => setError(e.message));
      loadBookings().catch(e => setError(e.message));
    }
  }, [user?.token]);

  async function cancelBooking(id) {
    if (!confirm("Cancel this reservation?")) return;
    setBusyId(id);
    setError("");
    try {
      await api(`/bookings/${id}/cancel`, { method: "PATCH", token: user.token });
      await loadBookings();
    } catch (e) { setError(e.message); }
    finally { setBusyId(""); }
  }

  if (!user) return <Navigate to="/login" replace/>;
  if (error && !profile) return <p className="error-message">{error}</p>;
  if (!profile) return <p className="loading">Loading profile…</p>;

  return <section className="profile-page">
    <span className="eyebrow">YOUR STAYHUB ACCOUNT</span>
    <h1>Welcome, {profile.username}</h1>
    <div className="profile-card"><div className="profile-avatar">{profile.username.slice(0,1).toUpperCase()}</div><div><h2>{profile.username}</h2><p>{profile.role}</p><small>Member since {new Date(profile.createdAt).toLocaleDateString()}</small></div></div>
    <Link className="primary-button profile-link" to="/listings/new">Add a stay</Link>

    <section className="my-bookings">
      <div className="booking-list-heading"><div><span className="eyebrow">YOUR TRIPS</span><h2>My Bookings ({bookings.length})</h2></div><Link to="/">Explore stays</Link></div>
      {bookings.length === 0 ? <div className="empty-bookings"><p>You haven't reserved a stay yet.</p><Link to="/">Find your next getaway</Link></div> : bookings.map(item => <article className="booking-card" key={item._id}>
        <img src={item.listingImage} alt={item.listingTitle}/>
        <div className="booking-card-info"><span className={`booking-status ${item.status}`}>{item.status}</span><h3>{item.listingTitle}</h3><p>{item.listingLocation}</p><p>{formatDate(item.checkIn)} – {formatDate(item.checkOut)} · {item.guests} {item.guests === 1 ? "guest" : "guests"}</p><strong>₹{Number(item.totalPrice).toLocaleString("en-IN")} <small>({item.totalNights} nights)</small></strong>
          {item.status === "confirmed" && <button className="danger-button" disabled={busyId === item._id} onClick={() => cancelBooking(item._id)}>{busyId === item._id ? "Cancelling…" : "Cancel booking"}</button>}
        </div>
      </article>)}
    </section>
    {error && <p className="error-message">{error}</p>}
  </section>;
}
