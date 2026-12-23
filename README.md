# MediBridge Server

Backend API for **MediBridge**, a healthcare appointment platform.

- **Live backend:** https://medibridge-server-i36k.onrender.com
- **Live frontend:** https://medibridge-lac-pi.vercel.app
- **Frontend repo:** https://github.com/jahidul-taalha/doctor-client
- **Backend repo:** https://github.com/jahidul-taalha/Doctor-Server

## Overview

MediBridge Server is an Express.js REST API using MongoDB (Native Driver). It handles authentication, doctor profiles, appointment booking, Stripe payment verification, and role-based dashboard data.

## Roles

- **Patient:** register/login, browse doctors, book appointments, pay for eligible appointments, view own appointments/payments.
- **Doctor:** create/edit own doctor profile, view own appointments, approve/decline/complete appointments according to business rules.
- **Admin:** view dashboard stats, manage users (role/block), manage doctors, view/manage appointments and payment records.

Public registration always creates a **patient** account. Doctor/Admin roles are granted by an admin.

## Features (implemented in code)

- Email/password registration and login (JWT in HTTP-only cookie).
- Google sign-in (Google ID token verification) with safe account linking.
- Role-based authorization middleware (`patient`, `doctor`, `admin`).
- Doctor profile CRUD (doctor creates/updates own profile; admin can delete profile).
- Doctor listing with search/filter/sort/pagination and doctor details.
- Appointment availability by doctor/date.
- Appointment booking with server-side validation and double-booking prevention (MongoDB unique partial index for active slots).
- Appointment status workflow with role/ownership rules.
- Stripe Checkout session creation for eligible patient appointments.
- Stripe webhook verification (raw body signature verification) and idempotent payment processing.
- Dashboard/stats endpoints for patient/doctor/admin and public homepage stats.

## Tech Stack

- Node.js + Express (ES Modules)
- MongoDB Atlas + MongoDB Native Driver
- JWT (`jsonwebtoken`) + HTTP-only cookies
- `bcryptjs` for password hashing
- `google-auth-library` for Google token verification
- Stripe SDK for Checkout + webhook verification
- CORS configured for frontend origin

## Local Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
Create a `.env` file in `Doctor-Server` (do not commit it). Use `.env.example` as reference.

### 3. Run the server
```bash
npm run dev
```
Production-style start:
```bash
npm start
```

Server default: `http://localhost:5000` (or `PORT` from env).

## Environment Variables (names only)

```env
PORT=5000
CLIENT_URL=http://localhost:3000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/
DB_NAME=medibridge
JWT_SECRET=your_jwt_secret_here
JWT_EXPIRES_IN=7d
NODE_ENV=development
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax
GOOGLE_CLIENT_ID=your_google_client_id_here
STRIPE_SECRET_KEY=your_stripe_secret_key_here
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret_here
```

For production (Render + Vercel cross-origin cookies), use HTTPS URLs and production cookie settings (`NODE_ENV=production`; secure cookies/SameSite=None as configured by code).

## Main API Routes

### Health/Auth
- `GET /api/health`
- `POST /api/auth/register` (patient registration)
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me` (auth required)
- `POST /api/auth/google`

### Users (Admin / profile)
- `GET /api/users` (admin)
- `GET /api/users/:id` (owner/admin)
- `PUT /api/users/profile` (auth)
- `PATCH /api/users/:id/role` (admin)
- `PATCH /api/users/:id/block` (admin)
- `PATCH /api/users/:id/unblock` (admin)

### Doctors
- `GET /api/doctors` (public list, search/filter/sort/pagination)
- `GET /api/doctors/me` (doctor, own profile)
- `GET /api/doctors/:id` (public details)
- `POST /api/doctors` (doctor, create own profile)
- `PUT /api/doctors/:id` (owner/admin)
- `DELETE /api/doctors/:id` (admin)

### Appointments
- `GET /api/appointments/availability/:doctorId`
- `POST /api/appointments` (patient)
- `GET /api/appointments/my` (auth, role-scoped)
- `GET /api/appointments` (admin)
- `GET /api/appointments/:id` (owner doctor/patient/admin)
- `PATCH /api/appointments/:id/status` (role/ownership/business rules)

### Payments / Stripe
- `POST /api/payments/create-checkout-session` (patient)
- `GET /api/payments/my` (patient)
- `GET /api/payments` (admin)
- `GET /api/payments/appointment/:appointmentId` (owner doctor/patient/admin)
- `POST /api/payments/webhook` (Stripe webhook, signature verified)

### Stats
- `GET /api/stats/public`
- `GET /api/stats/dashboard` (auth, role-based)

## How to Create the First Admin and a Doctor

1. **Register a normal account** from the frontend Register page (public registration creates a patient).
2. **Make the first admin (manual, one-time):** in MongoDB Atlas/Compass/mongosh, find that user in the `users` collection and set `role` to `"admin"` (do not store or share passwords).
   - Example (mongosh): `db.users.updateOne({ email: "admin@example.com" }, { $set: { role: "admin" } })`
3. **Create a doctor user:** register another account as a normal patient first.
4. **Grant Doctor role:** log in as admin, open Admin > Users, and change that user's role to `doctor`.
5. **Create doctor profile:** the doctor logs in, opens the Doctor Dashboard, and fills the "Create doctor profile" form (specialization, fee, availability etc.).

## Notes

- Do not commit `.env` or secrets.
- Stripe appointment payment is marked paid only after verified webhook processing.
- This repo does not include an automated test script in `package.json` (the default test script is a placeholder).

## Demo Doctor Seed Script

seedDoctors.js creates 5 clearly fictional demo doctors (and linked demo doctor user accounts) for local/testing use.

- Dry run by default (no DB writes): 
ode seedDoctors.js
- Apply writes: 
ode seedDoctors.js --confirm
- Idempotent (upserts by demo email/userId). Never overwrites real/non-demo accounts.
- Demo users: role doctor, @example.com email, no password, no googleId, isDemo: true.
- **Do not run against production until you confirm and have considered a backup.**
