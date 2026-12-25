# StayHub

A MERN property-listing and booking app.

## Features
- Register and log in (JWT), create, edit and delete your own listings, reviews
- Date-based booking with overlap checks, booking history and cancellation (no payments)
- Server-side search, filters, sorting and pagination
- Debounced search, response compression, ETag caching, lazy-loaded images
- Optional Cloudinary image upload

## Run locally
Needs Node.js 18+ and MongoDB (local or Atlas).

```bash
npm install
cp .env.example .env    # PowerShell: Copy-Item .env.example .env
# edit .env: MONGO_URL and JWT_SECRET
npm run seed            # replaces the listings collection with sample data
npm run build
npm start               # http://localhost:3003
```

For development, run `npm run dev:server` and `npm run dev` in two terminals, then open http://localhost:5173.

`npm test` needs a seeded **test** database. Never point it at real data.

## Limitations
A learning project, not production-ready. Booking overlap checks are not atomic across simultaneous requests. Run `npm audit` before deploying.
