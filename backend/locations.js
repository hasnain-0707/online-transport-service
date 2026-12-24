// Bhakkar area locations with rough grid positions (km from Bhakkar City)
// used only to estimate distance and a suggested fare. Distances are
// approximate; the final fare is always agreed between passenger and driver.
// Hasnain: confirm / adjust these areas and rates with local knowledge.
const LOCATIONS = [
  { name: 'Bhakkar City', group: 'Bhakkar', x: 0, y: 0 },
  { name: 'Railway Station Bhakkar', group: 'Bhakkar', x: 1, y: 1 },
  { name: 'DHQ Hospital Bhakkar', group: 'Bhakkar', x: -1, y: 1 },
  { name: 'University of Bhakkar Area', group: 'Bhakkar', x: 3, y: -2 },
  { name: 'Jhang Road Bhakkar', group: 'Bhakkar', x: 4, y: 2 },
  { name: 'Behal', group: 'Bhakkar', x: -8, y: 6 },
  { name: 'Sarai Muhajir', group: 'Bhakkar', x: 12, y: -8 },
  { name: 'Darya Khan', group: 'Bhakkar District', x: -4, y: 24 },
  { name: 'Kallur Kot', group: 'Bhakkar District', x: -2, y: 48 },
  { name: 'Mankera', group: 'Bhakkar District', x: 34, y: -18 },
  { name: 'Mianwali', group: 'City to City', x: 18, y: 78 },
  { name: 'Layyah', group: 'City to City', x: -38, y: -62 },
  { name: 'Dera Ismail Khan', group: 'City to City', x: -78, y: 28 },
  { name: 'Jhang', group: 'City to City', x: 92, y: 34 },
  { name: 'Faisalabad', group: 'City to City', x: 168, y: 62 },
  { name: 'Multan', group: 'City to City', x: 62, y: -138 },
];

function distanceKm(aName, bName) {
  const a = LOCATIONS.find((l) => l.name === aName);
  const b = LOCATIONS.find((l) => l.name === bName);
  if (!a || !b) return null;
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.max(1, Math.round(d * 1.25)); // road factor
}

function suggestedFare(rates, vehicleType, pickup, drop) {
  const rate = rates[vehicleType];
  if (!rate) return null;
  const km = distanceKm(pickup, drop);
  if (km === null) return null;
  const fare = Math.max(rate.min, rate.base + km * rate.perKm);
  return { km, fare: Math.round(fare / 10) * 10 };
}

module.exports = { LOCATIONS, distanceKm, suggestedFare };
