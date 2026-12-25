require("dotenv").config();
const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const compression = require("compression");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const listingRoutes = require("./routes/listingRoutes");
const bookingRoutes = require("./routes/bookingRoutes");
const uploadRoutes = require("./routes/uploadRoutes");
const { categories } = require("./models");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) throw new Error("Set JWT_SECRET to a random string of at least 24 characters in .env");
const app = express();
app.disable("x-powered-by");
app.set("etag", "weak");
app.use(express.json({ limit: "1mb" }));
app.use("/api", (req, res, next) => {
  const started = process.hrtime.bigint();
  const originalWriteHead = res.writeHead;
  res.writeHead = function (...args) {
    res.setHeader("Server-Timing", `app;dur=${(Number(process.hrtime.bigint() - started) / 1e6).toFixed(2)}`);
    return originalWriteHead.apply(this, args);
  };
  next();
});
app.use("/api", compression({ threshold: 0 }));
app.use("/api", (req, res, next) => {
  const publicRead = req.method === "GET" && req.path.startsWith("/listings");
  res.set("Cache-Control", publicRead ? "no-cache" : "no-store");
  if (publicRead) res.vary("Accept-Encoding");
  next();
});
app.get("/api/health", (req, res) => res.json({ ok: true, database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" }));
app.get("/api/categories", (req, res) => res.json(categories));
app.use("/api", authRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api", (req, res) => res.status(404).json({ error: "API route not found" }));
app.use(express.static(path.join(__dirname, "../frontend/dist"), { maxAge: "1h" }));
app.get("*", (req, res, next) => res.sendFile(path.join(__dirname, "../frontend/dist/index.html"), error => error && next(error)));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || (error.name === "ValidationError" || error.name === "CastError" || error.name === "MulterError" ? 400 : error.code === 11000 ? 409 : 500);
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? "Internal server error" : error.message });
});
const port = Number(process.env.PORT || 3003);
if (require.main === module) connectDB()
  .then(() => app.listen(port, () => console.log(`StayHub listening on http://localhost:${port}`)))
  .catch(error => { console.error("MongoDB connection failed:", error.message); process.exit(1); });
module.exports = app;
