require("dotenv").config();
// npm test (MongoDB running and the deterministic dataset seeded).
// The server is started in a separate process on a test port.
const { spawn } = require("child_process");
const assert = require("assert");
function get(url, etag) {
  return new Promise((resolve, reject) => {
    require("http").get(url, { headers: { "Accept-Encoding": "br", ...(etag ? { "If-None-Match": etag } : {}) } }, (r) => {
      r.resume();
      r.on("end", () => resolve({ status: r.statusCode, etag: r.headers.etag, encoding: r.headers["content-encoding"] }));
    }).on("error", reject);
  });
}

const base = "http://127.0.0.1:3999";
let cleanupUser = null;
let cleanupUser2 = null;
let cleanupListing = null;
let cleanupUserId = null;
let cleanupUser2Id = null;

async function call(path, method = "GET", body, token) {
  const response = await fetch(base + "/api" + path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {})
    }
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

async function waitForServer(child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error("server exited before becoming ready");
    try {
      const response = await fetch(base + "/api/health");
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("server did not become ready (check MongoDB and MONGO_URL)");
}

async function run(fn) {
  const env = { ...process.env, PORT: "3999", JWT_SECRET: "test-only-secret-for-stayhub-tests" };
  const child = spawn(process.execPath, ["backend/index.js"], {
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  try {
    await waitForServer(child);
    await fn();
    console.log("PASS");
  } catch (error) {
    console.error("FAIL", error.message, stderr.trim());
    process.exitCode = 1;
  } finally {
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await Promise.race([
        new Promise((resolve) => child.once("exit", resolve)),
        new Promise((resolve) => setTimeout(resolve, 3000))
      ]);
      if (child.exitCode === null) child.kill("SIGKILL");
    }
    if (cleanupUser) {
      try {
        const mongoose = require("mongoose");
        await mongoose.connect(process.env.MONGO_URL);
        if (cleanupListing) await mongoose.connection.collection("listings").deleteOne({ _id: new mongoose.Types.ObjectId(cleanupListing) });
        if (cleanupUserId || cleanupUser2Id) await mongoose.connection.collection("bookings").deleteMany({ guest: { $in: [cleanupUserId, cleanupUser2Id].filter(Boolean).map(id => new mongoose.Types.ObjectId(id)) } });
        await mongoose.connection.collection("users").deleteOne({ username: cleanupUser });
        if (cleanupUser2) await mongoose.connection.collection("users").deleteOne({ username: cleanupUser2 });
        await mongoose.disconnect();
      } catch (error) {
        console.error("Test cleanup warning:", error.message);
      }
      cleanupUser = null;
      cleanupUser2 = null;
      cleanupListing = null;
      cleanupUserId = null;
      cleanupUser2Id = null;
    }
  }
}

(async () => {
  await run(async () => {
    const url = base + "/api/listings?page=1&limit=12";
    const first = await get(url);
    assert.strictEqual(first.encoding, "br", "responses are compressed");
    assert.strictEqual((await get(url, first.etag)).status, 304, "ETag revalidation returns 304");
    const q = async (query = "") => (await call("/listings" + (query ? "?" + query : ""))).data;
    const all = await q();
    assert(all.total > 0, "database has been seeded");
    const last = await q("page=9999&limit=10");
    assert.strictEqual(last.page, last.totalPages);
    assert.strictEqual((await q("page=-3&limit=10")).page, 1);
    assert.strictEqual((await q("page=abc&limit=10")).page, 1);
    assert.deepStrictEqual((await q("q=zzzz-no-match&page=1&limit=10")).items, []);
    const sample = all.items[0];
    const lowToHigh = await q("sort=price-low&page=1&limit=10");
    const highToLow = await q("sort=price-high&page=1&limit=10");
    assert(lowToHigh.items[0].price <= lowToHigh.items[lowToHigh.items.length - 1].price, "ascending price sort");
    assert(highToLow.items[0].price >= highToLow.items[highToLow.items.length - 1].price, "descending price sort");
    const combined = await q(`q=${encodeURIComponent(sample.location)}&category=${encodeURIComponent(sample.category)}&maxPrice=${sample.price}&page=1&limit=10`);
    assert(combined.total > 0);
    assert(combined.items.every((item) =>
      item.location.toLowerCase().includes(sample.location.toLowerCase()) &&
      item.category === sample.category && item.price <= sample.price
    ), "combined server-side filters");

    const username = "test" + Date.now();
    cleanupUser = username;
    const credentials = { username, password: "secret1" };
    const registration = await call("/register", "POST", credentials);
    assert.strictEqual(registration.status, 201);
    assert.strictEqual((await call("/register", "POST", credentials)).status, 409);
    assert.strictEqual((await call("/login", "POST", credentials)).status, 200);
    assert.strictEqual((await call("/login", "POST", { ...credentials, password: "wrongpw" })).status, 401);
    const token = registration.data.token;
    cleanupUserId = registration.data.id;
    const username2 = "other" + Date.now();
    cleanupUser2 = username2;
    const secondRegistration = await call("/register", "POST", { username: username2, password: "secret1" });
    assert.strictEqual(secondRegistration.status, 201);
    const otherToken = secondRegistration.data.token;
    cleanupUser2Id = secondRegistration.data.id;

    const listing = {
      title: "Research test listing", description: "Temporary test record",
      location: "Testville", country: "Testland", category: "Farm", price: 5, image: "https://example.com/test.jpg"
    };
    assert.strictEqual((await call("/listings", "POST", listing)).status, 401);
    const created = await call("/listings", "POST", listing, token);
    assert.strictEqual(created.status, 201);
    cleanupListing = created.data._id;
    assert.strictEqual(String(created.data.owner), registration.data.id, "listing owner matches authenticated user");

    const detailUrl = base + "/api/listings/" + created.data._id;
    const oldEtag = (await get(detailUrl)).etag;
    assert.strictEqual((await call("/listings/" + created.data._id, "PUT", { title: "Forbidden update" }, otherToken)).status, 403, "another user cannot edit listing");
    assert.strictEqual((await call("/listings/" + created.data._id, "DELETE", undefined, otherToken)).status, 403, "another user cannot delete listing");
    assert.strictEqual((await call("/listings/ffffffffffffffffffffffff", "PUT", { title: "Missing" }, token)).status, 404, "missing listing returns 404");
    assert.strictEqual((await call("/listings/" + created.data._id, "PUT", { category: "Not a category" }, token)).status, 400, "invalid category rejected");
    assert.strictEqual((await call("/listings/" + created.data._id, "PUT", { image: "javascript:alert(1)" }, token)).status, 400, "invalid image URL rejected");
    const updated = await call("/listings/" + created.data._id, "PUT", { title: "Updated research listing" }, token);
    assert.strictEqual(updated.status, 200);
    assert.strictEqual(updated.data.image, listing.image, "partial update preserves image");
    assert.strictEqual(updated.data.category, listing.category, "partial update preserves category");
    const changed = await get(detailUrl, oldEtag);
    assert.strictEqual(changed.status, 200, "updated resource does not return stale 304");
    assert.notStrictEqual(changed.etag, oldEtag, "updated resource receives a changed ETag");

    // Booking extension: authentication, owner protection, overlap prevention and cancellation.
    assert.strictEqual((await call("/bookings")).status, 401, "booking history requires authentication");
    assert.strictEqual((await call("/bookings", "POST", {}, token)).status, 400, "invalid booking payload rejected");
    assert.strictEqual((await call("/bookings", "POST", {
      listingId: "ffffffffffffffffffffffff", checkIn: "2035-06-10", checkOut: "2035-06-12", guests: 1
    }, token)).status, 404, "unknown stay cannot be booked");
    assert.strictEqual((await call("/bookings", "POST", {
      listingId: "ffffffffffffffffffffffff", checkIn: "2035-02-30", checkOut: "2035-06-12", guests: 1
    }, token)).status, 400, "invalid calendar date rejected");
    const ownBooking = await call("/bookings", "POST", {
      listingId: created.data._id, checkIn: "2035-06-10", checkOut: "2035-06-12", guests: 1
    }, token);
    assert.strictEqual(ownBooking.status, 403, "listing owner cannot book own stay");
    const dateOffset = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const checkIn = dateOffset(10);
    const checkOut = dateOffset(13);
    const bookingPayload = { listingId: created.data._id, checkIn, checkOut, guests: 2 };
    assert.strictEqual((await call("/bookings", "POST", { ...bookingPayload, guests: 0 }, otherToken)).status, 400,
      "invalid guest count rejected");
    assert.strictEqual((await call("/bookings", "POST", { ...bookingPayload, checkOut: checkIn }, otherToken)).status, 400,
      "checkout must be after check-in");
    const booking = await call("/bookings", "POST", bookingPayload, otherToken);
    assert.strictEqual(booking.status, 201, "authenticated guest can reserve another user's listing");
    assert.strictEqual(booking.data.totalNights, 3, "booking stores correct night count");
    assert.strictEqual(booking.data.totalPrice, 15, "booking snapshots total price");
    assert.strictEqual((await call("/bookings", "POST", bookingPayload, otherToken)).status, 409, "overlapping reservation is rejected");
    assert.strictEqual((await call(`/bookings/${booking.data._id}/cancel`, "PATCH", undefined, token)).status, 403,
      "another user cannot cancel a guest's booking");
    assert.strictEqual((await call(`/bookings/${booking.data._id}/cancel`, "PATCH", undefined, otherToken)).status, 200,
      "booking guest can cancel reservation");
    const myBookings = await call("/bookings", "GET", undefined, otherToken);
    assert.strictEqual(myBookings.status, 200);
    assert(myBookings.data.some(item => item._id === booking.data._id && item.status === "cancelled"),
      "guest can view cancelled booking in booking history");
    const rebook = await call("/bookings", "POST", bookingPayload, otherToken);
    assert.strictEqual(rebook.status, 201, "cancellation releases the dates");
    assert.strictEqual((await call(`/bookings/${rebook.data._id}/cancel`, "PATCH", undefined, otherToken)).status, 200);

    const review = await call(`/listings/${created.data._id}/reviews`, "POST",
      { rating: 4, comment: "temporary review" }, token);
    assert.strictEqual(review.status, 201);
    const inList = (await q(`q=${encodeURIComponent("Updated research listing")}`)).items[0];
    assert.strictEqual(inList.reviews[0].rating, 4, "list returns ratings for cards");
    assert.strictEqual(inList.reviews[0].comment, undefined, "list omits review text");
    const reviewId = review.data.reviews[0]._id;
    const deletedReview = await call(`/listings/${created.data._id}/reviews/${reviewId}`, "DELETE", undefined, token);
    assert.strictEqual(deletedReview.status, 200);
    assert.strictEqual(deletedReview.data.reviews.length, 0);

    assert.strictEqual((await call("/listings/" + created.data._id, "DELETE", undefined, token)).status, 200);
    assert.strictEqual((await call("/listings/bad")).status, 400);

  });
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
