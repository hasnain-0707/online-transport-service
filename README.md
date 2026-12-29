# Online Transport Service

A web-based transport service connecting passengers in **Bhakkar, Pakistan**
with local car, rickshaw and bike drivers — built around **fare negotiation**:
the passenger offers their own fare, drivers accept it or counter-offer, and
the passenger chooses a driver by rating, vehicle and fare. The final fare is
agreed before the ride and paid to the driver directly in cash.

Final Year Project (FYP) by **Hasnain Tahir**.

## Features (Phase 1 — implemented)

- **Passenger accounts** — register/login with mobile number and password.
- **Driver accounts** — vehicle type (car / rickshaw / bike), model and number
  plate; account stays *pending* until the admin approves it; online/offline toggle.
- **Fare negotiation (core)** — suggested fare from approximate distance ×
  per-km rate, passenger offers their own fare, online drivers with a matching
  vehicle see the route and fare before responding, accept or counter-offer
  with arrival minutes, or skip with no penalty.
- **Driver choice** — passenger compares offers (driver name, rating, vehicle,
  plate, arrival time, fare) and chooses one; other offers close automatically.
- **Ride status flow** — searching → confirmed → driver on way → arrived →
  in progress → completed; cancellation by passenger or driver with a reason.
- **WhatsApp contact** — after a driver is chosen, a WhatsApp button opens a
  chat with the driver's real registered number, ride details prefilled.
  Phone numbers are only shared after a driver is chosen.
- **Ratings** — passenger and driver rate each other (1–5 stars + comment)
  after a completed ride; ratings show on future offers.
- **Driver dashboard** — open requests, active ride, completed rides,
  earnings total, rating.
- **Admin panel** — approve/reject drivers, edit suggested-fare rates, view
  all passengers/drivers/rides, download a JSON backup.
- **Locations** — Bhakkar areas (Bhakkar City, Darya Khan, Mankera, Kallur Kot,
  Behal, Sarai Muhajir, Railway Station, DHQ Hospital, University of Bhakkar
  area, Jhang Road) plus city-to-city destinations (Mianwali, Layyah,
  Dera Ismail Khan, Jhang, Faisalabad, Multan), with a free-text pickup detail.
- **Classroom demo** — admin can add clearly labelled **DEMO drivers** who
  auto-offer on new requests so the bidding flow can be shown on one screen.
  They are opt-in only, never auto-seeded, and removable in one click.
  No fake drivers, rides, stats or testimonials exist by default.

## Run it (sab se asaan tareeqa — Vite)

1. Agar repo pehle se computer par hai to us folder mein `git pull` karein,
   warna clone karein:
   `git clone https://github.com/hasnain-0707/online-transport-service.git`
2. Project ke root folder mein terminal khol kar pehli dafa:
   ```bash
   npm install
   ```
   Ye ek hi command frontend (Vite) aur backend dono ke packages
   install kar degi.
3. Phir project chalane ke liye:
   ```bash
   npm run dev
   ```
   Is se backend (port 5000) aur Vite website (port 5176) dono ek sath
   start ho jayenge.
4. Browser mein kholein: **http://localhost:5176**
   Backend API: **http://localhost:5000**
5. Band karne ke liye terminal mein `Ctrl + C` dabayein.

Koi database ya `.env` setup nahi chahiye — data `backend/data/db.json`
mein save hota hai (ye file GitHub par nahi jati).

### Admin login

Website par **Login → Admin** tab mein password likhein.
Local default password: `admin123`

> ⚠️ Ye sirf apne computer ke liye hai. Website ko online (deploy) karne se
> pehle backend mein `ADMIN_PASSWORD` environment variable set karke apna
> mazboot password rakhein, warna koi bhi admin panel khol sakta hai.

### Teacher ko demo dikhana hai?

1. Admin login karke **"Add demo drivers (for presentation)"** dabayein.
2. Logout karke ek passenger account banayein aur ride book karein —
   DEMO driver ki offer khud aa jayegi, aap driver choose karke pura flow
   dikha sakte hain.
3. Demo ke baad admin panel se **"Remove demo drivers"** kar dein.

## Scripts (root folder se)

```bash
npm run dev           # backend (5000) + Vite website (5176) dono ek sath
npm run dev:frontend  # sirf Vite website
npm run dev:backend   # sirf backend API
npm run build         # frontend ka production build
```

## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | React, Vite, CSS (responsive, mobile-first) |
| Backend | Node.js, Express (REST API) |
| Data (local) | JSON file store behind a small data layer (`backend/store.js`) |
| Data (deployment) | MongoDB Atlas — planned, see below |
| Auth | Mobile number + hashed password (scrypt), session tokens |

## Project structure

```text
online-transport-service/
├── package.json               # root scripts: npm install, npm run dev
├── frontend/                  # React + Vite (port 5176)
│   └── src/                   # App.jsx (all screens), api.js, index.css
├── backend/
│   ├── server.js              # API: auth, rides, offers, ratings, admin
│   ├── store.js               # JSON data layer
│   ├── locations.js           # Bhakkar areas + suggested-fare calculation
│   └── data/db.json           # runtime data (gitignored, created on first run)
└── docs/
    └── implementation-plan.md # original plan + implementation status
```

## Deployment (next step, not done yet)

Planned: frontend on **Vercel**, backend on **Render**, database on
**MongoDB Atlas**.

Before deploying:

1. Replace the JSON store with MongoDB Atlas (the data layer in
   `backend/store.js` is the single place to change). A JSON file on a
   hosted server can reset on restart/redeploy, so real accounts and rides
   must not live there.
2. Set `ADMIN_PASSWORD` (strong password) in the backend host's environment
   variables.
3. Set `VITE_API_URL` on the frontend host to the deployed backend URL.
4. Back up data from the admin panel (**Download backup**) before redeploying.

## Phase 2 (planned, not built)

Live GPS tracking, SMS OTP login, online payment, official driver
verification, parcel/freight services, and map-based pickup pin selection.

## Developer

Hasnain Tahir — https://github.com/hasnain-0707
