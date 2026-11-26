# Emerald Hotel Essentials - Express Backend (Render Ready)

Production-ready Node.js and Express backend for the **Emerald Hotel Essentials** luxury hospitality procurement e-commerce platform.

---

## Features
- **Express 4.x** with JSON & URL-encoded body parsing
- **Strict & Dynamic CORS Configuration**:
  - Automatically permits requests from your live Vercel frontend (`https://vercel.app`, `https://*.vercel.app`, and `process.env.FRONTEND_URL`)
  - Permits local dev ports (`http://localhost:5173`, `http://localhost:3000`, `http://localhost:5000`)
- **Render.com Compatibility**:
  - Listens on `process.env.PORT || 5000` on `0.0.0.0`
  - Health check endpoint `GET /` returning 200 OK for Render's zero-downtime health monitoring
- **Data Storage**:
  - SQLite database (`emerald.db`) with automatic table creation & pre-seeded luxury catalog products
  - Self-healing in-memory fallback to prevent 500 errors in stateless containers
- **API Endpoints**:
  - `GET /`: Health check status for Render
  - `GET /health`: Secondary health check
  - `GET /api/products`: Full luxury catalog
  - `POST /api/auth/register`: Hotelier account creation with hotel classification
  - `POST /api/auth/login`: Hotelier sign in with PBKDF2 hash verification
  - `POST /api/auth/logout`: Invalidate session
  - `GET /api/auth/me`: Authenticated user profile, active quotes, and state
  - `POST /api/quotes`: Submit procurement quote request (`EMQ-YYYY-XXXX`)
  - `GET /api/quotes`: List quotes for authenticated hotelier
  - `POST /api/samples`: Lead generation / sample kit request
  - `POST /api/user-sync`: Cart & wishlist synchronization

---

## Environment Variables (.env)

| Variable | Description | Example |
|---|---|---|
| `PORT` | Server listening port (Render sets this automatically) | `5000` |
| `NODE_ENV` | Environment mode | `production` |
| `FRONTEND_URL` | Your live Vercel frontend URL | `https://emerald-hotel-essentials.vercel.app` |
| `JWT_SECRET` | Secret key for cryptographic sessions | `your_secret_key_here` |

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start server
npm start
```

The server will run on `http://localhost:5000`.
Health check test: Open `http://localhost:5000/` in your browser.
