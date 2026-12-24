// Online Transport Service — backend API
// Fare-negotiation (bidding) model: passenger offers a fare, drivers accept
// or counter-offer, passenger chooses a driver. Original project by
// Hasnain Tahir (FYP). Data: JSON file store (see store.js); MongoDB Atlas
// is the documented deployment step.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { load, save } = require('./store');
const { LOCATIONS, suggestedFare } = require('./locations');

const app = express();
const PORT = process.env.PORT || 5000;
// Local default only so Hasnain can run it immediately. He MUST set a real
// ADMIN_PASSWORD in the environment before deploying anywhere public.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const db = load();
const id = () => crypto.randomBytes(9).toString('hex');
const now = () => new Date().toISOString();

// ---------- helpers ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function checkPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(test));
}
function makeSession(userId, role) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = { userId, role, expires: Date.now() + 1000 * 60 * 60 * 24 * 30 };
  save();
  return token;
}
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const s = db.sessions[token];
  if (!s || s.expires < Date.now()) return res.status(401).json({ error: 'Please login first.' });
  req.session = s;
  if (s.role === 'admin') { req.user = { id: 'admin', role: 'admin', name: 'Admin' }; return next(); }
  const user = db.users.find((u) => u.id === s.userId);
  if (!user) return res.status(401).json({ error: 'Account not found. Please login again.' });
  req.user = user;
  next();
}
function requireRole(role) {
  return (req, res, next) =>
    req.user.role === role ? next() : res.status(403).json({ error: `Only ${role} can do this.` });
}
function publicUser(u) {
  if (!u) return null;
  const ratings = u.ratings || [];
  return {
    id: u.id, name: u.name, phone: u.phone, role: u.role,
    vehicle: u.vehicle || null, status: u.status, online: !!u.online,
    isDemo: !!u.isDemo,
    rating: ratings.length ? +(ratings.reduce((a, r) => a + r.stars, 0) / ratings.length).toFixed(1) : null,
    ratingCount: ratings.length,
    createdAt: u.createdAt,
  };
}
function normalisePhone(phone) {
  let p = String(phone || '').replace(/[^\d]/g, '');
  if (p.startsWith('0')) p = '92' + p.slice(1);
  if (p.length === 10 && p.startsWith('3')) p = '92' + p;
  return p;
}
const VEHICLES = ['car', 'rickshaw', 'bike'];
const ACTIVE = ['searching', 'confirmed', 'driver_on_way', 'arrived', 'in_progress'];

function rideView(ride, viewer) {
  const passenger = db.users.find((u) => u.id === ride.passengerId);
  const driver = ride.driverId ? db.users.find((u) => u.id === ride.driverId) : null;
  const offers = ride.offers.map((o) => {
    const d = db.users.find((u) => u.id === o.driverId);
    return { ...o, driver: publicUser(d) };
  });
  return {
    ...ride, offers,
    passenger: publicUser(passenger),
    driver: publicUser(driver),
    // phone numbers only shared once a driver is chosen (or to admin)
    passengerPhone: viewer && (viewer.role === 'admin' || ride.driverId === viewer.id) ? passenger?.phone : undefined,
    driverPhone: viewer && (viewer.role === 'admin' || ride.passengerId === viewer.id) && driver ? driver.phone : undefined,
  };
}

// Demo drivers (opt-in from admin, clearly labelled) auto-offer on new
// requests so the bidding flow can be demonstrated on one screen.
function demoAutoOffers(ride) {
  const demos = db.users.filter(
    (u) => u.isDemo && u.role === 'driver' && u.status === 'approved' && u.online &&
      u.vehicle && u.vehicle.type === ride.vehicleType
  );
  demos.forEach((d, i) => {
    const factor = [1, 1.12, 0.94][i % 3];
    ride.offers.push({
      id: id(), driverId: d.id,
      fare: Math.round((ride.offeredFare * factor) / 10) * 10,
      etaMinutes: 5 + i * 4, status: 'pending', createdAt: now(), isDemo: true,
    });
  });
}

// ---------- public ----------
app.get('/api/health', (req, res) =>
  res.json({ ok: true, service: 'online-transport-service', time: now() }));

app.get('/api/meta', (req, res) =>
  res.json({ locations: LOCATIONS, rates: db.rates, vehicles: VEHICLES }));

app.get('/api/fare-estimate', (req, res) => {
  const { vehicleType, pickup, drop } = req.query;
  const est = suggestedFare(db.rates, vehicleType, pickup, drop);
  res.json(est || { km: null, fare: null });
});

// ---------- auth ----------
app.post('/api/auth/register', (req, res) => {
  const { name, phone, password, role, vehicle } = req.body || {};
  if (!name?.trim() || !phone?.trim() || !password || password.length < 6)
    return res.status(400).json({ error: 'Name, phone and a password of at least 6 characters are required.' });
  if (!['passenger', 'driver'].includes(role))
    return res.status(400).json({ error: 'Choose passenger or driver.' });
  const cleanPhone = normalisePhone(phone);
  if (cleanPhone.length < 11) return res.status(400).json({ error: 'Enter a valid mobile number.' });
  if (db.users.some((u) => u.phone === cleanPhone))
    return res.status(409).json({ error: 'This phone number already has an account. Please login.' });
  let veh = null;
  if (role === 'driver') {
    if (!vehicle || !VEHICLES.includes(vehicle.type) || !vehicle.model?.trim() || !vehicle.plate?.trim())
      return res.status(400).json({ error: 'Driver must add vehicle type, model and number plate.' });
    veh = { type: vehicle.type, model: vehicle.model.trim(), plate: vehicle.plate.trim().toUpperCase() };
  }
  const user = {
    id: id(), name: name.trim(), phone: cleanPhone,
    passwordHash: hashPassword(password), role, vehicle: veh,
    status: role === 'driver' ? 'pending' : 'approved',
    online: false, ratings: [], isDemo: false, createdAt: now(),
  };
  db.users.push(user); save();
  res.status(201).json({ token: makeSession(user.id, role), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { phone, password } = req.body || {};
  const user = db.users.find((u) => u.phone === normalisePhone(phone));
  if (!user || !checkPassword(password || '', user.passwordHash))
    return res.status(401).json({ error: 'Phone number or password is wrong.' });
  res.json({ token: makeSession(user.id, user.role), user: publicUser(user) });
});

app.post('/api/admin/login', (req, res) => {
  if ((req.body || {}).password !== ADMIN_PASSWORD)
    return res.status(401).json({ error: 'Admin password is wrong.' });
  res.json({ token: makeSession('admin', 'admin'), user: { id: 'admin', name: 'Admin', role: 'admin' } });
});

app.get('/api/auth/me', auth, (req, res) =>
  res.json({ user: req.user.role === 'admin' ? req.user : publicUser(req.user) }));

app.patch('/api/me/online', auth, requireRole('driver'), (req, res) => {
  if (req.user.status !== 'approved')
    return res.status(403).json({ error: 'Your driver account is waiting for admin approval.' });
  req.user.online = !!(req.body || {}).online; save();
  res.json({ user: publicUser(req.user) });
});

// ---------- rides ----------
app.post('/api/rides', auth, requireRole('passenger'), (req, res) => {
  const b = req.body || {};
  const pickup = (b.pickup || '').trim();
  const drop = (b.drop || '').trim();
  if (!pickup || !drop) return res.status(400).json({ error: 'Pickup and drop locations are required.' });
  if (pickup === drop) return res.status(400).json({ error: 'Pickup and drop cannot be the same place.' });
  if (!VEHICLES.includes(b.vehicleType)) return res.status(400).json({ error: 'Choose car, rickshaw or bike.' });
  const offeredFare = Number(b.offeredFare);
  if (!offeredFare || offeredFare < 50) return res.status(400).json({ error: 'Offer a fare of at least Rs 50.' });
  const already = db.rides.find((r) => r.passengerId === req.user.id && ACTIVE.includes(r.status));
  if (already) return res.status(409).json({ error: 'You already have an active ride request. Finish or cancel it first.' });
  const est = suggestedFare(db.rates, b.vehicleType, pickup, drop);
  const ride = {
    id: id(), passengerId: req.user.id, driverId: null,
    pickup, drop, pickupDetail: (b.pickupDetail || '').trim(), dropDetail: (b.dropDetail || '').trim(),
    vehicleType: b.vehicleType, offeredFare, suggestedFare: est ? est.fare : null,
    distanceKm: est ? est.km : null, finalFare: null,
    scheduledAt: b.scheduledAt || null,
    passengers: Math.max(1, Math.min(10, Number(b.passengers) || 1)),
    note: (b.note || '').trim(),
    status: 'searching', offers: [], cancelReason: null,
    passengerRating: null, driverRating: null,
    createdAt: now(), updatedAt: now(),
  };
  demoAutoOffers(ride);
  db.rides.push(ride); save();
  res.status(201).json({ ride: rideView(ride, req.user) });
});

app.get('/api/rides/mine', auth, (req, res) => {
  const mine = db.rides.filter((r) =>
    req.user.role === 'passenger' ? r.passengerId === req.user.id : r.driverId === req.user.id);
  res.json({ rides: mine.slice().reverse().map((r) => rideView(r, req.user)) });
});

app.get('/api/rides/open', auth, requireRole('driver'), (req, res) => {
  if (req.user.status !== 'approved') return res.json({ rides: [], pendingApproval: true });
  if (!req.user.online) return res.json({ rides: [], offline: true });
  const open = db.rides.filter((r) =>
    r.status === 'searching' && r.vehicleType === req.user.vehicle.type &&
    !r.offers.some((o) => o.driverId === req.user.id && o.status === 'skipped'));
  res.json({ rides: open.slice().reverse().map((r) => rideView(r, req.user)) });
});

app.post('/api/rides/:id/offers', auth, requireRole('driver'), (req, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found.' });
  if (ride.status !== 'searching') return res.status(409).json({ error: 'This ride is no longer searching for drivers.' });
  if (req.user.status !== 'approved' || !req.user.online)
    return res.status(403).json({ error: 'Go online with an approved driver account first.' });
  if (ride.vehicleType !== req.user.vehicle.type)
    return res.status(400).json({ error: 'This ride needs a different vehicle type.' });
  const fare = Number((req.body || {}).fare);
  const eta = Number((req.body || {}).etaMinutes);
  if (!fare || fare < 50) return res.status(400).json({ error: 'Offer a fare of at least Rs 50.' });
  const existing = ride.offers.find((o) => o.driverId === req.user.id);
  if (existing) {
    existing.fare = fare; existing.etaMinutes = eta || existing.etaMinutes;
    existing.status = 'pending'; existing.createdAt = now();
  } else {
    ride.offers.push({ id: id(), driverId: req.user.id, fare, etaMinutes: eta || 10, status: 'pending', createdAt: now() });
  }
  ride.updatedAt = now(); save();
  res.status(201).json({ ride: rideView(ride, req.user) });
});

app.post('/api/rides/:id/skip', auth, requireRole('driver'), (req, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found.' });
  if (!ride.offers.some((o) => o.driverId === req.user.id))
    ride.offers.push({ id: id(), driverId: req.user.id, fare: null, etaMinutes: null, status: 'skipped', createdAt: now() });
  save();
  res.json({ ok: true });
});

app.post('/api/rides/:id/choose', auth, requireRole('passenger'), (req, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride || ride.passengerId !== req.user.id) return res.status(404).json({ error: 'Ride not found.' });
  if (ride.status !== 'searching') return res.status(409).json({ error: 'A driver is already chosen for this ride.' });
  const offer = ride.offers.find((o) => o.id === (req.body || {}).offerId && o.status === 'pending');
  if (!offer) return res.status(400).json({ error: 'That offer is no longer available.' });
  ride.driverId = offer.driverId;
  ride.finalFare = offer.fare;
  ride.status = 'confirmed';
  ride.offers.forEach((o) => { o.status = o.id === offer.id ? 'accepted' : (o.status === 'pending' ? 'closed' : o.status); });
  ride.updatedAt = now(); save();
  res.json({ ride: rideView(ride, req.user) });
});

const DRIVER_NEXT = {
  confirmed: 'driver_on_way', driver_on_way: 'arrived',
  arrived: 'in_progress', in_progress: 'completed',
};
app.patch('/api/rides/:id/status', auth, requireRole('driver'), (req, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride || ride.driverId !== req.user.id) return res.status(404).json({ error: 'Ride not found.' });
  const next = DRIVER_NEXT[ride.status];
  if (!next || (req.body || {}).status !== next)
    return res.status(400).json({ error: `Ride cannot move from ${ride.status} to ${(req.body || {}).status}.` });
  ride.status = next; ride.updatedAt = now(); save();
  res.json({ ride: rideView(ride, req.user) });
});

app.post('/api/rides/:id/cancel', auth, (req, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found.' });
  const isPassenger = ride.passengerId === req.user.id;
  const isDriver = ride.driverId === req.user.id;
  if (!isPassenger && !isDriver) return res.status(403).json({ error: 'You cannot cancel this ride.' });
  if (['in_progress', 'completed', 'cancelled'].includes(ride.status))
    return res.status(409).json({ error: 'This ride cannot be cancelled now.' });
  ride.status = 'cancelled';
  ride.cancelReason = ((req.body || {}).reason || '').trim() || (isPassenger ? 'Cancelled by passenger' : 'Cancelled by driver');
  ride.cancelledBy = isPassenger ? 'passenger' : 'driver';
  ride.updatedAt = now(); save();
  res.json({ ride: rideView(ride, req.user) });
});

app.post('/api/rides/:id/rate', auth, (req, res) => {
  const ride = db.rides.find((r) => r.id === req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found.' });
  if (ride.status !== 'completed') return res.status(409).json({ error: 'Rating is possible after the ride is completed.' });
  const stars = Number((req.body || {}).stars);
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Give 1 to 5 stars.' });
  const comment = ((req.body || {}).comment || '').trim();
  if (ride.passengerId === req.user.id) {
    if (ride.passengerRating) return res.status(409).json({ error: 'You already rated this ride.' });
    ride.passengerRating = { stars, comment, at: now() };
    const driver = db.users.find((u) => u.id === ride.driverId);
    if (driver) driver.ratings.push({ stars, comment, rideId: ride.id, at: now() });
  } else if (ride.driverId === req.user.id) {
    if (ride.driverRating) return res.status(409).json({ error: 'You already rated this ride.' });
    ride.driverRating = { stars, comment, at: now() };
    const passenger = db.users.find((u) => u.id === ride.passengerId);
    if (passenger) passenger.ratings.push({ stars, comment, rideId: ride.id, at: now() });
  } else return res.status(403).json({ error: 'You were not part of this ride.' });
  ride.updatedAt = now(); save();
  res.json({ ride: rideView(ride, req.user) });
});

app.get('/api/driver/summary', auth, requireRole('driver'), (req, res) => {
  const done = db.rides.filter((r) => r.driverId === req.user.id && r.status === 'completed');
  res.json({
    completedRides: done.length,
    earnings: done.reduce((a, r) => a + (r.finalFare || 0), 0),
    rating: publicUser(req.user).rating, ratingCount: publicUser(req.user).ratingCount,
  });
});

// ---------- admin ----------
app.get('/api/admin/overview', auth, requireRole('admin'), (req, res) => {
  res.json({
    users: db.users.map(publicUser),
    rides: db.rides.slice().reverse().map((r) => rideView(r, req.user)),
    rates: db.rates,
    demoDriversAdded: db.demoDriversAdded,
    counts: {
      passengers: db.users.filter((u) => u.role === 'passenger' && !u.isDemo).length,
      drivers: db.users.filter((u) => u.role === 'driver' && !u.isDemo).length,
      pendingDrivers: db.users.filter((u) => u.role === 'driver' && u.status === 'pending').length,
      rides: db.rides.length,
      completed: db.rides.filter((r) => r.status === 'completed').length,
    },
  });
});

app.patch('/api/admin/drivers/:id', auth, requireRole('admin'), (req, res) => {
  const driver = db.users.find((u) => u.id === req.params.id && u.role === 'driver');
  if (!driver) return res.status(404).json({ error: 'Driver not found.' });
  const status = (req.body || {}).status;
  if (!['approved', 'rejected', 'pending'].includes(status))
    return res.status(400).json({ error: 'Status must be approved, rejected or pending.' });
  driver.status = status;
  if (status !== 'approved') driver.online = false;
  save();
  res.json({ user: publicUser(driver) });
});

app.put('/api/admin/rates', auth, requireRole('admin'), (req, res) => {
  const rates = (req.body || {}).rates || {};
  for (const v of VEHICLES) {
    const r = rates[v];
    if (!r || [r.base, r.perKm, r.min].some((n) => !(Number(n) >= 0)))
      return res.status(400).json({ error: `Rates for ${v} must be numbers (base, perKm, min).` });
    db.rates[v] = { base: Number(r.base), perKm: Number(r.perKm), min: Number(r.min) };
  }
  save();
  res.json({ rates: db.rates });
});

// Opt-in demo drivers for classroom demonstration. Clearly labelled DEMO,
// no phone numbers, removable in one click, never auto-seeded.
app.post('/api/admin/demo-drivers', auth, requireRole('admin'), (req, res) => {
  if (db.users.some((u) => u.isDemo)) return res.json({ ok: true, already: true });
  const demos = [
    { name: 'DEMO Driver — Car', vehicle: { type: 'car', model: 'Demo Car', plate: 'DEMO-1' } },
    { name: 'DEMO Driver — Rickshaw', vehicle: { type: 'rickshaw', model: 'Demo Rickshaw', plate: 'DEMO-2' } },
    { name: 'DEMO Driver — Bike', vehicle: { type: 'bike', model: 'Demo Bike', plate: 'DEMO-3' } },
  ];
  demos.forEach((d) => db.users.push({
    id: id(), name: d.name, phone: '', passwordHash: '', role: 'driver',
    vehicle: d.vehicle, status: 'approved', online: true,
    ratings: [], isDemo: true, createdAt: now(),
  }));
  db.demoDriversAdded = true; save();
  res.status(201).json({ ok: true });
});

app.delete('/api/admin/demo-drivers', auth, requireRole('admin'), (req, res) => {
  const demoIds = db.users.filter((u) => u.isDemo).map((u) => u.id);
  db.users = db.users.filter((u) => !u.isDemo);
  db.rides.forEach((r) => { r.offers = r.offers.filter((o) => !demoIds.includes(o.driverId)); });
  db.demoDriversAdded = false; save();
  res.json({ ok: true, removed: demoIds.length });
});

app.get('/api/admin/export', auth, requireRole('admin'), (req, res) => {
  const safe = {
    exportedAt: now(), rates: db.rates,
    users: db.users.map(publicUser),
    rides: db.rides,
  };
  res.setHeader('Content-Disposition', 'attachment; filename="transport-backup.json"');
  res.json(safe);
});

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

if (require.main === module) {
  app.listen(PORT, () => console.log(`Online Transport Service API running on http://localhost:${PORT}`));
}
module.exports = app;
