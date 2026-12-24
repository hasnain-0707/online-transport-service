// Simple JSON file data layer for local / FYP use.
// Deployment step: replace this layer with MongoDB Atlas (see README).
// Runtime data lives in backend/data/db.json and is gitignored.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const DEFAULT_RATES = {
  car: { base: 150, perKm: 45, min: 250 },
  rickshaw: { base: 80, perKm: 25, min: 150 },
  bike: { base: 60, perKm: 18, min: 100 },
};

function emptyDb() {
  return {
    users: [],        // passengers + drivers
    rides: [],        // ride requests with embedded offers
    sessions: {},     // token -> { userId, role, expires }
    rates: JSON.parse(JSON.stringify(DEFAULT_RATES)),
    demoDriversAdded: false,
  };
}

let db = null;

function load() {
  if (db) return db;
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    db.users = db.users || [];
    db.rides = db.rides || [];
    db.sessions = db.sessions || {};
    db.rates = db.rates || JSON.parse(JSON.stringify(DEFAULT_RATES));
  } catch {
    db = emptyDb();
  }
  return db;
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

module.exports = { load, save, DEFAULT_RATES, DB_FILE };
