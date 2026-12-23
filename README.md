# MediBridge Server

Backend API for **MediBridge**, a healthcare appointment platform.

- **Live backend:** https://medibridge-server-i36k.onrender.com
- **Live frontend:** https://medibridge-lac-pi.vercel.app
- **Frontend repo:** https://github.com/jahidul-taalha/doctor-client
- **Backend repo:** https://github.com/jahidul-taalha/Doctor-Server

## Overview

MediBridge Server is an Express.js REST API using MongoDB (Native Driver). It handles authentication, doctor profiles, appointment booking, Stripe payment verification, and role-based dashboard data.

## Tech Stack

- Node.js + Express (ES Modules)
- MongoDB Atlas + MongoDB Native Driver
- JWT (`jsonwebtoken`) + HTTP-only cookies
- `bcryptjs` (password hashing)
- `google-auth-library` (Google ID token verification)
- Stripe SDK (Checkout + webhook verification)
- CORS/origin checks for frontend-backend communication

## Roles

- **Patient:** register/login, browse doctors, book appointments, pay eligible appointments, view own appointments/payments/dashboard.
- **Doctor:** create/edit own doctor profile, view own appointments, approve/decline/complete appointments by allowed rules.
- **Admin:** view dashboard stats, manage users (role/block/doctor-request approval), manage doctors, view/manage appointments and payment records.

Public registration creates a **patient** account. A user may submit a **doctor access request** during registration (`accountType: "doctor"`), but the backend still creates the account as `patient` with `doctorRequest: "pending"`; an admin must grant the Doctor role. The backend does not accept a public `role` field.

## Features (implemented)

- Email/password registration + login (JWT in HTTP-only cookie)
- Google sign-in (Google ID token verification) with safe account linking
- Role-based authorization middleware (`patient`, `doctor`, `admin`)
- Doctor profile CRUD (doctor creates/updates own profile; admin can delete profile)
- Public doctor listing (search/filter/sort/pagination) and doctor details
- Doctor availability by date
- Appointment booking with server-side validation
- Double-booking prevention (MongoDB unique partial index for active slots)
- Appointment status workflow with role/ownership rules
- Stripe Checkout session creation for eligible patient appointments
- Stripe webhook verification (raw body signature) + idempotent payment processing
- Dashboard stats endpoints (public + role-based)
- Demo doctor seed script (`seedDoctors.js`, dry-run by default)

## Folder Structure (main)

```text
Doctor-Server/
  server.js
  seedDoctors.js
  .env.example
  src/
    app.js
    config/db.js
    middleware/ (verifyToken, verifyRole, verifyOrigin)
    utils/ (cookie, googleToken, validation)
    module/
      auth/
      user/
      doctor/
      appointment/
      payment/
      stats/
```

## Database Collections (MongoDB)

- **users**: name, email, password (hashed, for email/password users), role, isBlocked, doctorRequest (optional), googleId (optional), timestamps, demo flags for seeded demo users.
- **doctors**: userId, name, specialization, qualifications, experience, consultationFee, availability, bio, profileImage, isDemo (optional), timestamps.
- **appointments**: patient/doctor references, snapshot fields (names/emails/specialization/fee/date/slot/reason), status, timestamps.
- **payments**: appointment/patient/doctor references, Stripe session/payment IDs, amount, currency, status, stripeEventIds, timestamps.

## Local Setup

1. Install dependencies
   ```bash
   npm install
   ```
2. Create `.env` (do not commit). Use `.env.example`.
3. Run dev server
   ```bash
   npm run dev
   ```
4. Production-style start
   ```bash
   npm start
   ```

Server default: `http://localhost:5000` (or `PORT`).

## Environment Variables (purpose)

```env
PORT=5000                          # Server port
CLIENT_URL=http://localhost:3000   # Allowed frontend origin(s), comma-separated
MONGODB_URI=...                    # MongoDB Atlas connection string
DB_NAME=medibridge                 # Database name
JWT_SECRET=...                     # JWT signing secret
JWT_EXPIRES_IN=7d                  # JWT/cookie lifetime
NODE_ENV=development               # development/production
COOKIE_SECURE=false                # true in production HTTPS
COOKIE_SAME_SITE=lax               # none for cross-site production cookies
GOOGLE_CLIENT_ID=...               # Google OAuth Web Client ID (same as frontend)
STRIPE_SECRET_KEY=...              # Stripe secret key
STRIPE_WEBHOOK_SECRET=...          # Stripe webhook signing secret
```

## Main API Endpoints

### Health/Auth
- `GET /api/health`
- `POST /api/auth/register` (patient registration; optional doctor request via `accountType:"doctor"`)
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me` (auth)
- `POST /api/auth/google`

### Users
- `GET /api/users` (admin)
- `GET /api/users/:id` (owner/admin)
- `PUT /api/users/profile` (auth)
- `PATCH /api/users/:id/role` (admin)
- `PATCH /api/users/:id/block` (admin)
- `PATCH /api/users/:id/unblock` (admin)

### Doctors
- `GET /api/doctors` (public, search/filter/sort/pagination)
- `GET /api/doctors/me` (doctor)
- `GET /api/doctors/:id` (public)
- `POST /api/doctors` (doctor)
- `PUT /api/doctors/:id` (owner/admin)
- `DELETE /api/doctors/:id` (admin)

### Appointments
- `GET /api/appointments/availability/:doctorId`
- `POST /api/appointments` (patient)
- `GET /api/appointments/my` (auth)
- `GET /api/appointments` (admin)
- `GET /api/appointments/:id` (owner/admin)
- `PATCH /api/appointments/:id/status` (role/ownership rules)

### Payments
- `POST /api/payments/create-checkout-session` (patient)
- `GET /api/payments/my` (patient)
- `GET /api/payments` (admin)
- `GET /api/payments/appointment/:appointmentId` (owner/admin)
- `POST /api/payments/webhook` (Stripe webhook, signature verified)

### Stats
- `GET /api/stats/public`
- `GET /api/stats/dashboard` (auth, role-based)

## Stripe Setup

- Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
- Checkout is created by backend (`/api/payments/create-checkout-session`) using DB appointment fee.
- Webhook endpoint: `/api/payments/webhook` (raw body + Stripe signature verification).
- Appointment becomes `paid` only after verified webhook processing.

## Google Setup

- Create a Google OAuth Web Client ID.
- Set the same client ID in backend `GOOGLE_CLIENT_ID` and frontend `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
- Add frontend origins in Google Console (local + deployed Vercel URL).

## Demo Doctor Seed Script

`seedDoctors.js` creates 10 clearly fictional demo doctors + linked demo doctor users.

- Dry run (default, no writes): `npm run seed:doctors`
- Apply writes: `npm run seed:doctors -- --confirm`
- Idempotent (upserts by demo email/userId). Never overwrites real/non-demo accounts.
- Demo users: role `doctor`, `@example.com` email, no password, no googleId, `isDemo: true`.
- Demo doctors: `isDemo: true`, `approvalStatus: "approved"`, `isActive: true`.
- **Do not run against production until you confirm and have considered a backup.**

## How to Create First Admin and a Doctor

1. Register a normal account from frontend `/register` (patient account).
2. Promote first admin manually in MongoDB (`users` collection): set `role: "admin"` for that user.
3. For a doctor: register as patient (or submit doctor request from register page).
4. Admin logs in and approves/sets role to `doctor` in Admin > Users.
5. Doctor logs in and creates profile from Doctor Dashboard.

## Notes

- Do not commit `.env` or secrets.
- `npm test` is currently a placeholder (no automated test suite configured in package.json).
