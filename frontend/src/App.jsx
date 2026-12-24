import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getToken, setToken, rs, waLink } from './api.js';

const VEHICLE_LABEL = { car: '🚗 Car', rickshaw: '🛺 Rickshaw', bike: '🏍️ Bike' };
const STATUS_LABEL = {
  searching: 'Searching for drivers…', confirmed: 'Driver confirmed',
  driver_on_way: 'Driver is on the way', arrived: 'Driver has arrived',
  in_progress: 'Ride in progress', completed: 'Completed', cancelled: 'Cancelled',
};
const DRIVER_NEXT = {
  confirmed: ['driver_on_way', 'Start: I am on my way'],
  driver_on_way: ['arrived', 'I have arrived'],
  arrived: ['in_progress', 'Passenger picked up — start ride'],
  in_progress: ['completed', 'Complete ride'],
};

function Stars({ value }) {
  if (!value) return <span className="muted">No rating yet</span>;
  return <span className="stars">★ {value}</span>;
}

function LocationSelect({ label, value, onChange, locations }) {
  const groups = [...new Set(locations.map((l) => l.group))];
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">Select place…</option>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {locations.filter((l) => l.group === g).map((l) => (
              <option key={l.name} value={l.name}>{l.name}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [meta, setMeta] = useState({ locations: [], rates: {} });
  const [view, setView] = useState('home'); // home | auth | dashboard | admin
  const [authMode, setAuthMode] = useState('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rides, setRides] = useState([]);
  const [openRides, setOpenRides] = useState([]);
  const [summary, setSummary] = useState(null);
  const [adminData, setAdminData] = useState(null);
  const pollRef = useRef(null);

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 5000); };
  const fail = (e) => setError(e.message || String(e));

  useEffect(() => {
    api('/api/meta').then(setMeta).catch(() => {});
    if (getToken()) {
      api('/api/auth/me')
        .then(({ user }) => { setUser(user); setView(user.role === 'admin' ? 'admin' : 'dashboard'); })
        .catch(() => setToken(''));
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!user || user.role === 'admin') return;
    try {
      const mine = await api('/api/rides/mine');
      setRides(mine.rides);
      if (user.role === 'driver') {
        const [open, sum] = await Promise.all([
          api('/api/rides/open'), api('/api/driver/summary'),
        ]);
        setOpenRides(open.rides); setSummary(sum);
      }
    } catch { /* keep last state while polling */ }
  }, [user]);

  const refreshAdmin = useCallback(async () => {
    try { setAdminData(await api('/api/admin/overview')); } catch (e) { fail(e); }
  }, []);

  useEffect(() => {
    if (view === 'dashboard') {
      refresh();
      pollRef.current = setInterval(refresh, 4000);
      return () => clearInterval(pollRef.current);
    }
    if (view === 'admin') refreshAdmin();
  }, [view, refresh, refreshAdmin]);

  function logout() {
    setToken(''); setUser(null); setRides([]); setOpenRides([]);
    setAdminData(null); setView('home');
  }
  function onAuthed(data) {
    setToken(data.token); setUser(data.user); setError('');
    setView(data.user.role === 'admin' ? 'admin' : 'dashboard');
    flash(`Welcome, ${data.user.name}!`);
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setView(user ? (user.role === 'admin' ? 'admin' : 'dashboard') : 'home')}>
          <span className="brand-mark">◈</span>
          <span>Online Transport Service<small>Bhakkar · اپنا کرایہ خود طے کریں</small></span>
        </button>
        <nav>
          {user ? (
            <>
              <span className="who">{user.name} · {user.role}</span>
              <button className="btn ghost" onClick={logout}>Logout</button>
            </>
          ) : (
            <>
              <button className="btn ghost" onClick={() => { setAuthMode('login'); setView('auth'); }}>Login</button>
              <button className="btn primary" onClick={() => { setAuthMode('register'); setView('auth'); }}>Register</button>
            </>
          )}
        </nav>
      </header>

      {error && <div className="banner error" onClick={() => setError('')}>{error} ✕</div>}
      {notice && <div className="banner ok">{notice}</div>}

      <main>
        {view === 'home' && (
          <Home meta={meta} goAuth={(mode) => { setAuthMode(mode); setView('auth'); }} />
        )}
        {view === 'auth' && (
          <Auth mode={authMode} setMode={setAuthMode} onAuthed={onAuthed} fail={fail} />
        )}
        {view === 'dashboard' && user?.role === 'passenger' && (
          <Passenger user={user} meta={meta} rides={rides} refresh={refresh} fail={fail} flash={flash} />
        )}
        {view === 'dashboard' && user?.role === 'driver' && (
          <Driver user={user} setUser={setUser} rides={rides} openRides={openRides}
            summary={summary} refresh={refresh} fail={fail} flash={flash} />
        )}
        {view === 'admin' && user?.role === 'admin' && (
          <Admin data={adminData} refresh={refreshAdmin} fail={fail} flash={flash} />
        )}
      </main>

      <footer>
        Online Transport Service — a Final Year Project by Hasnain Tahir.
        Passenger and driver agree the fare together; pay the driver directly in cash.
      </footer>
    </div>
  );
}

function Home({ meta, goAuth }) {
  const [pickup, setPickup] = useState('Bhakkar City');
  const [drop, setDrop] = useState('Darya Khan');
  const [vehicleType, setVehicleType] = useState('car');
  const [estimate, setEstimate] = useState(null);

  useEffect(() => {
    if (pickup && drop && pickup !== drop) {
      api(`/api/fare-estimate?vehicleType=${vehicleType}&pickup=${encodeURIComponent(pickup)}&drop=${encodeURIComponent(drop)}`)
        .then(setEstimate).catch(() => setEstimate(null));
    } else setEstimate(null);
  }, [pickup, drop, vehicleType]);

  return (
    <>
      <section className="hero">
        <h1>Your ride, <span className="accent">your fare.</span></h1>
        <p>
          Bhakkar ke musafir aur local car, rickshaw aur bike drivers ko jodne wali service.
          Aap apna kiraya pesh karein, driver qabool kare ya apna kiraya bataye —
          phir aap rating aur gaari dekh kar driver khud chunein.
        </p>
        <div className="hero-actions">
          <button className="btn primary big" onClick={() => goAuth('register')}>Book a ride</button>
          <button className="btn ghost big" onClick={() => goAuth('register')}>Drive &amp; earn</button>
        </div>
      </section>

      <section className="card estimate">
        <h2>Check suggested fare</h2>
        <div className="grid3">
          <LocationSelect label="Pickup" value={pickup} onChange={setPickup} locations={meta.locations} />
          <LocationSelect label="Drop" value={drop} onChange={setDrop} locations={meta.locations} />
          <label className="field"><span>Vehicle</span>
            <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
              {Object.entries(VEHICLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
        {estimate?.fare ? (
          <p className="estimate-out">
            Approx. {estimate.km} km · Suggested fare <strong>{rs(estimate.fare)}</strong>
            <span className="muted"> — you can offer your own fare when booking.</span>
          </p>
        ) : <p className="muted">Select two different places to see a suggested fare.</p>}
      </section>

      <section className="steps">
        {[
          ['1', 'Jagah chunein', 'Pickup aur drop select karein, suggested fare dekhein.'],
          ['2', 'Kiraya pesh karein', 'Apna fare offer karein — jo aap dena chahte hain.'],
          ['3', 'Driver jawab de', 'Driver qabool kare ya apna kiraya aur time bataye.'],
          ['4', 'Driver chunein', 'Rating, gaari aur kiraya dekh kar best offer select karein.'],
          ['5', 'Safar mukammal', 'WhatsApp par rabta, cash payment, phir rating dein.'],
        ].map(([n, t, d]) => (
          <div className="step" key={n}><span className="step-n">{n}</span><h3>{t}</h3><p>{d}</p></div>
        ))}
      </section>
    </>
  );
}

function Auth({ mode, setMode, onAuthed, fail }) {
  const [form, setForm] = useState({
    name: '', phone: '', password: '', role: 'passenger',
    vehicleType: 'car', vehicleModel: '', vehiclePlate: '', adminPassword: '',
  });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try {
      if (mode === 'admin') {
        onAuthed(await api('/api/admin/login', { method: 'POST', body: { password: form.adminPassword } }));
      } else if (mode === 'login') {
        onAuthed(await api('/api/auth/login', { method: 'POST', body: { phone: form.phone, password: form.password } }));
      } else {
        onAuthed(await api('/api/auth/register', {
          method: 'POST',
          body: {
            name: form.name, phone: form.phone, password: form.password, role: form.role,
            vehicle: form.role === 'driver'
              ? { type: form.vehicleType, model: form.vehicleModel, plate: form.vehiclePlate } : undefined,
          },
        }));
      }
    } catch (err) { fail(err); } finally { setBusy(false); }
  }

  return (
    <section className="card narrow">
      <div className="tabs">
        <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Login</button>
        <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Register</button>
        <button className={mode === 'admin' ? 'on' : ''} onClick={() => setMode('admin')}>Admin</button>
      </div>
      <form onSubmit={submit} className="form">
        {mode === 'admin' ? (
          <label className="field"><span>Admin password</span>
            <input type="password" value={form.adminPassword} onChange={set('adminPassword')} required />
          </label>
        ) : (
          <>
            {mode === 'register' && (
              <>
                <label className="field"><span>Full name</span>
                  <input value={form.name} onChange={set('name')} required placeholder="Your name" /></label>
                <label className="field"><span>I am a</span>
                  <select value={form.role} onChange={set('role')}>
                    <option value="passenger">Passenger</option>
                    <option value="driver">Driver</option>
                  </select></label>
                {form.role === 'driver' && (
                  <>
                    <label className="field"><span>Vehicle type</span>
                      <select value={form.vehicleType} onChange={set('vehicleType')}>
                        {Object.entries(VEHICLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select></label>
                    <label className="field"><span>Vehicle model</span>
                      <input value={form.vehicleModel} onChange={set('vehicleModel')} required placeholder="e.g. Suzuki Mehran 2018" /></label>
                    <label className="field"><span>Number plate</span>
                      <input value={form.vehiclePlate} onChange={set('vehiclePlate')} required placeholder="e.g. BHK-1234" /></label>
                    <p className="muted">Driver account admin approval ke baad online ho sakta hai.</p>
                  </>
                )}
              </>
            )}
            <label className="field"><span>Mobile number</span>
              <input value={form.phone} onChange={set('phone')} required placeholder="03xx-xxxxxxx" inputMode="tel" /></label>
            <label className="field"><span>Password</span>
              <input type="password" value={form.password} onChange={set('password')} required minLength={6} /></label>
          </>
        )}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Login'}
        </button>
      </form>
    </section>
  );
}

function RideCard({ ride, children }) {
  return (
    <article className="card ride">
      <div className="ride-head">
        <strong>{ride.pickup} → {ride.drop}</strong>
        <span className={`pill ${ride.status}`}>{STATUS_LABEL[ride.status]}</span>
      </div>
      <p className="muted">
        {VEHICLE_LABEL[ride.vehicleType]}
        {ride.distanceKm ? ` · approx. ${ride.distanceKm} km` : ''}
        {ride.scheduledAt ? ` · ${new Date(ride.scheduledAt).toLocaleString()}` : ' · Now'}
        {` · ${ride.passengers} passenger(s)`}
      </p>
      {ride.pickupDetail && <p>Pickup detail: {ride.pickupDetail}</p>}
      {ride.note && <p>Note: {ride.note}</p>}
      <p>
        Offered fare <strong>{rs(ride.offeredFare)}</strong>
        {ride.suggestedFare ? <span className="muted"> (suggested {rs(ride.suggestedFare)})</span> : null}
        {ride.finalFare ? <> · Final fare <strong className="accent">{rs(ride.finalFare)}</strong></> : null}
      </p>
      {ride.driver && (
        <p>Driver: <strong>{ride.driver.name}</strong> <Stars value={ride.driver.rating} />
          {ride.driver.vehicle ? ` · ${ride.driver.vehicle.model} · ${ride.driver.vehicle.plate}` : ''}</p>
      )}
      {ride.cancelReason && <p className="muted">Cancel reason: {ride.cancelReason}</p>}
      {children}
    </article>
  );
}

function RateBox({ ride, who, refresh, fail, flash }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const already = who === 'passenger' ? ride.passengerRating : ride.driverRating;
  if (ride.status !== 'completed') return null;
  if (already) return <p className="muted">You rated this ride ★ {already.stars}{already.comment ? ` — “${already.comment}”` : ''}</p>;
  return (
    <div className="rate">
      <span>Rate this ride:</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={n <= stars ? 'star on' : 'star'} onClick={() => setStars(n)}>★</button>
      ))}
      <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" />
      <button className="btn primary" onClick={async () => {
        try {
          await api(`/api/rides/${ride.id}/rate`, { method: 'POST', body: { stars, comment } });
          flash('Rating saved. Shukriya!'); refresh();
        } catch (e) { fail(e); }
      }}>Submit rating</button>
    </div>
  );
}

function Passenger({ user, meta, rides, refresh, fail, flash }) {
  const active = rides.find((r) => ['searching', 'confirmed', 'driver_on_way', 'arrived', 'in_progress'].includes(r.status));
  const history = rides.filter((r) => r !== active);
  const [form, setForm] = useState({
    pickup: 'Bhakkar City', drop: '', pickupDetail: '', vehicleType: 'car',
    offeredFare: '', scheduledAt: '', passengers: 1, note: '',
  });
  const [estimate, setEstimate] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    if (form.pickup && form.drop && form.pickup !== form.drop) {
      api(`/api/fare-estimate?vehicleType=${form.vehicleType}&pickup=${encodeURIComponent(form.pickup)}&drop=${encodeURIComponent(form.drop)}`)
        .then((est) => {
          setEstimate(est);
          if (est.fare) setForm((f) => ({ ...f, offeredFare: f.offeredFare || est.fare }));
        }).catch(() => setEstimate(null));
    }
  }, [form.pickup, form.drop, form.vehicleType]);

  async function book(e) {
    e.preventDefault();
    try {
      await api('/api/rides', {
        method: 'POST',
        body: { ...form, offeredFare: Number(form.offeredFare), passengers: Number(form.passengers),
          scheduledAt: form.scheduledAt || null },
      });
      flash('Ride request bhej di gayi. Drivers ke jawab ka intezar karein.');
      setForm({ ...form, offeredFare: '', note: '' });
      refresh();
    } catch (err) { fail(err); }
  }

  return (
    <>
      <h2 className="page-title">Assalam-o-Alaikum, {user.name}</h2>
      {active ? (
        <>
          <h3>Your active ride</h3>
          <RideCard ride={active}>
            {active.status === 'searching' && (
              <div className="offers">
                <h4>Driver offers ({active.offers.filter((o) => o.status === 'pending').length})</h4>
                {active.offers.filter((o) => o.status === 'pending').length === 0 &&
                  <p className="muted">Abhi koi offer nahi aayi. Online drivers ko aap ki request nazar aa rahi hai…</p>}
                {active.offers.filter((o) => o.status === 'pending').map((o) => (
                  <div className="offer" key={o.id}>
                    <div>
                      <strong>{o.driver?.name}</strong> <Stars value={o.driver?.rating} />
                      <div className="muted">
                        {o.driver?.vehicle?.model} · {o.driver?.vehicle?.plate} · {o.etaMinutes} min away
                        {o.isDemo ? ' · DEMO' : ''}
                      </div>
                    </div>
                    <div className="offer-side">
                      <strong className="accent">{rs(o.fare)}</strong>
                      <button className="btn primary" onClick={async () => {
                        try {
                          await api(`/api/rides/${active.id}/choose`, { method: 'POST', body: { offerId: o.id } });
                          flash('Driver confirm ho gaya!'); refresh();
                        } catch (e) { fail(e); }
                      }}>Choose driver</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {active.driver && active.driverPhone && waLink(active.driverPhone, '') && (
              <a className="btn whatsapp" target="_blank" rel="noreferrer"
                href={waLink(active.driverPhone,
                  `Assalam-o-Alaikum, main ${user.name}. Meri ride ${active.pickup} se ${active.drop} tak confirm hai, fare ${rs(active.finalFare)}.`)}>
                WhatsApp driver
              </a>
            )}
            {!['in_progress'].includes(active.status) && (
              <button className="btn danger ghost" onClick={async () => {
                const reason = prompt('Cancel karne ki wajah (optional):') ?? '';
                try {
                  await api(`/api/rides/${active.id}/cancel`, { method: 'POST', body: { reason } });
                  flash('Ride cancel kar di gayi.'); refresh();
                } catch (e) { fail(e); }
              }}>Cancel ride</button>
            )}
          </RideCard>
        </>
      ) : (
        <section className="card">
          <h3>Book a ride — apna kiraya khud pesh karein</h3>
          <form onSubmit={book} className="form grid2">
            <LocationSelect label="Pickup" value={form.pickup}
              onChange={(v) => setForm({ ...form, pickup: v, offeredFare: '' })} locations={meta.locations} />
            <LocationSelect label="Drop" value={form.drop}
              onChange={(v) => setForm({ ...form, drop: v, offeredFare: '' })} locations={meta.locations} />
            <label className="field"><span>Pickup detail (street / landmark)</span>
              <input value={form.pickupDetail} onChange={set('pickupDetail')} placeholder="e.g. Near main bazaar gate" /></label>
            <label className="field"><span>Vehicle</span>
              <select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value, offeredFare: '' })}>
                {Object.entries(VEHICLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
            <label className="field"><span>Your offered fare (Rs)</span>
              <input type="number" min="50" step="10" value={form.offeredFare} onChange={set('offeredFare')} required />
              {estimate?.fare && <small className="muted">Suggested {rs(estimate.fare)} · approx. {estimate.km} km</small>}
            </label>
            <label className="field"><span>When (leave empty for now)</span>
              <input type="datetime-local" value={form.scheduledAt} onChange={set('scheduledAt')} /></label>
            <label className="field"><span>Passengers</span>
              <input type="number" min="1" max="10" value={form.passengers} onChange={set('passengers')} /></label>
            <label className="field"><span>Note for driver</span>
              <input value={form.note} onChange={set('note')} placeholder="e.g. 2 bags hain" /></label>
            <button className="btn primary big span2">Find a driver</button>
          </form>
        </section>
      )}

      <h3>Ride history</h3>
      {history.length === 0 && <p className="muted">Abhi koi purani ride nahi hai.</p>}
      {history.map((r) => (
        <RideCard key={r.id} ride={r}>
          <RateBox ride={r} who="passenger" refresh={refresh} fail={fail} flash={flash} />
        </RideCard>
      ))}
    </>
  );
}

function Driver({ user, setUser, rides, openRides, summary, refresh, fail, flash }) {
  const active = rides.find((r) => ['confirmed', 'driver_on_way', 'arrived', 'in_progress'].includes(r.status));
  const history = rides.filter((r) => r !== active);
  const [offerForms, setOfferForms] = useState({});

  async function toggleOnline() {
    try {
      const { user: u } = await api('/api/me/online', { method: 'PATCH', body: { online: !user.online } });
      setUser(u); flash(u.online ? 'Aap online hain. Requests nazar aayengi.' : 'Aap offline hain.');
      setTimeout(refresh, 300);
    } catch (e) { fail(e); }
  }

  return (
    <>
      <h2 className="page-title">Driver dashboard — {user.name}</h2>
      <section className="card driver-top">
        <div>
          <strong>{user.vehicle?.model}</strong> · {user.vehicle?.plate} · {VEHICLE_LABEL[user.vehicle?.type]}
          <div className="muted">
            Status: {user.status} · Rating <Stars value={summary?.rating} />
            {summary ? ` · Completed rides ${summary.completedRides} · Earnings ${rs(summary.earnings)}` : ''}
          </div>
        </div>
        {user.status === 'approved' ? (
          <button className={`btn big ${user.online ? 'danger' : 'primary'}`} onClick={toggleOnline}>
            {user.online ? 'Go offline' : 'Go online'}
          </button>
        ) : (
          <span className="pill searching">Admin approval ka intezar hai</span>
        )}
      </section>

      {active && (
        <>
          <h3>Your active ride</h3>
          <RideCard ride={active}>
            <p>Passenger: <strong>{active.passenger?.name}</strong> <Stars value={active.passenger?.rating} /></p>
            {active.passengerPhone && (
              <a className="btn whatsapp" target="_blank" rel="noreferrer"
                href={waLink(active.passengerPhone,
                  `Assalam-o-Alaikum, main aap ka driver ${user.name} hoon. Ride ${active.pickup} se ${active.drop}, fare ${rs(active.finalFare)}.`)}>
                WhatsApp passenger
              </a>
            )}
            {DRIVER_NEXT[active.status] && (
              <button className="btn primary big" onClick={async () => {
                try {
                  await api(`/api/rides/${active.id}/status`, {
                    method: 'PATCH', body: { status: DRIVER_NEXT[active.status][0] },
                  });
                  refresh();
                } catch (e) { fail(e); }
              }}>{DRIVER_NEXT[active.status][1]}</button>
            )}
            {active.status !== 'in_progress' && (
              <button className="btn danger ghost" onClick={async () => {
                const reason = prompt('Cancel karne ki wajah:') ?? '';
                try {
                  await api(`/api/rides/${active.id}/cancel`, { method: 'POST', body: { reason } });
                  refresh();
                } catch (e) { fail(e); }
              }}>Cancel ride</button>
            )}
          </RideCard>
        </>
      )}

      <h3>Open ride requests</h3>
      {!user.online && user.status === 'approved' && <p className="muted">Requests dekhne ke liye online ho jayein.</p>}
      {user.online && openRides.length === 0 && <p className="muted">Abhi koi nayi request nahi hai. Page khud refresh hota rahega.</p>}
      {openRides.map((r) => {
        const myOffer = r.offers.find((o) => o.driverId === user.id && o.status === 'pending');
        const f = offerForms[r.id] || { fare: myOffer?.fare || r.offeredFare, eta: myOffer?.etaMinutes || 10 };
        return (
          <RideCard key={r.id} ride={r}>
            <p>Passenger: <strong>{r.passenger?.name}</strong> <Stars value={r.passenger?.rating} /></p>
            {myOffer && <p className="accent">Aap ki offer bhej di gayi hai: {rs(myOffer.fare)} · {myOffer.etaMinutes} min</p>}
            <div className="offer-form">
              <label className="field"><span>Your fare (Rs)</span>
                <input type="number" min="50" step="10" value={f.fare}
                  onChange={(e) => setOfferForms({ ...offerForms, [r.id]: { ...f, fare: e.target.value } })} /></label>
              <label className="field"><span>Minutes to reach</span>
                <input type="number" min="1" max="120" value={f.eta}
                  onChange={(e) => setOfferForms({ ...offerForms, [r.id]: { ...f, eta: e.target.value } })} /></label>
              <button className="btn primary" onClick={async () => {
                try {
                  await api(`/api/rides/${r.id}/offers`, {
                    method: 'POST', body: { fare: Number(f.fare), etaMinutes: Number(f.eta) },
                  });
                  flash(Number(f.fare) === r.offeredFare ? 'Fare qabool kar liya gaya.' : 'Counter offer bhej di gayi.');
                  refresh();
                } catch (e) { fail(e); }
              }}>{Number(f.fare) === r.offeredFare ? 'Accept fare' : 'Send counter offer'}</button>
              <button className="btn ghost" onClick={async () => {
                try { await api(`/api/rides/${r.id}/skip`, { method: 'POST', body: {} }); refresh(); }
                catch (e) { fail(e); }
              }}>Skip</button>
            </div>
          </RideCard>
        );
      })}

      <h3>Your ride history</h3>
      {history.length === 0 && <p className="muted">Abhi koi ride nahi hai.</p>}
      {history.map((r) => (
        <RideCard key={r.id} ride={r}>
          <RateBox ride={r} who="driver" refresh={refresh} fail={fail} flash={flash} />
        </RideCard>
      ))}
    </>
  );
}

function Admin({ data, refresh, fail, flash }) {
  const [rates, setRates] = useState(null);
  useEffect(() => { if (data) setRates(JSON.parse(JSON.stringify(data.rates))); }, [data]);
  if (!data) return <p className="muted">Loading admin panel…</p>;
  const drivers = data.users.filter((u) => u.role === 'driver');
  const passengers = data.users.filter((u) => u.role === 'passenger');

  async function act(fn, msg) {
    try { await fn(); flash(msg); refresh(); } catch (e) { fail(e); }
  }

  return (
    <>
      <h2 className="page-title">Admin panel</h2>
      <section className="stats">
        <div><strong>{data.counts.passengers}</strong><span>Passengers</span></div>
        <div><strong>{data.counts.drivers}</strong><span>Drivers</span></div>
        <div><strong>{data.counts.pendingDrivers}</strong><span>Pending approval</span></div>
        <div><strong>{data.counts.rides}</strong><span>Total rides</span></div>
        <div><strong>{data.counts.completed}</strong><span>Completed</span></div>
      </section>

      <section className="card">
        <h3>Drivers</h3>
        {drivers.length === 0 && <p className="muted">Abhi koi driver register nahi hua.</p>}
        {drivers.map((d) => (
          <div className="row" key={d.id}>
            <div>
              <strong>{d.name}</strong> {d.isDemo && <span className="pill demo">DEMO</span>}{' '}
              <Stars value={d.rating} />
              <div className="muted">
                {d.phone || 'no phone'} · {d.vehicle?.model} · {d.vehicle?.plate} ·
                {' '}{VEHICLE_LABEL[d.vehicle?.type]} · {d.status}{d.online ? ' · online' : ''}
              </div>
            </div>
            {!d.isDemo && (
              <div className="row-actions">
                {d.status !== 'approved' && (
                  <button className="btn primary" onClick={() => act(
                    () => api(`/api/admin/drivers/${d.id}`, { method: 'PATCH', body: { status: 'approved' } }),
                    'Driver approve ho gaya.')}>Approve</button>
                )}
                {d.status !== 'rejected' && (
                  <button className="btn danger ghost" onClick={() => act(
                    () => api(`/api/admin/drivers/${d.id}`, { method: 'PATCH', body: { status: 'rejected' } }),
                    'Driver reject kar diya gaya.')}>Reject</button>
                )}
              </div>
            )}
          </div>
        ))}
        <hr />
        <h4>Classroom demo</h4>
        <p className="muted">
          Demo drivers sirf teacher ko bidding dikhane ke liye hain. Ye khud offer bhejte hain,
          in par DEMO likha nazar aata hai, aur ek click mein hat jate hain. Asal data mein shamil nahi hote.
        </p>
        {data.demoDriversAdded ? (
          <button className="btn danger" onClick={() => act(
            () => api('/api/admin/demo-drivers', { method: 'DELETE' }), 'Demo drivers hata diye gaye.')}>
            Remove demo drivers
          </button>
        ) : (
          <button className="btn primary" onClick={() => act(
            () => api('/api/admin/demo-drivers', { method: 'POST', body: {} }), 'Demo drivers add ho gaye.')}>
            Add demo drivers (for presentation)
          </button>
        )}
      </section>

      <section className="card">
        <h3>Suggested fare rates</h3>
        {rates && Object.keys(rates).map((v) => (
          <div className="grid4" key={v}>
            <strong className="rate-name">{VEHICLE_LABEL[v]}</strong>
            {['base', 'perKm', 'min'].map((k) => (
              <label className="field" key={k}><span>{k === 'base' ? 'Base fare' : k === 'perKm' ? 'Per km' : 'Minimum'} (Rs)</span>
                <input type="number" min="0" value={rates[v][k]}
                  onChange={(e) => setRates({ ...rates, [v]: { ...rates[v], [k]: e.target.value } })} /></label>
            ))}
          </div>
        ))}
        <button className="btn primary" onClick={() => act(
          () => api('/api/admin/rates', { method: 'PUT', body: { rates } }), 'Rates save ho gaye.')}>
          Save rates
        </button>
      </section>

      <section className="card">
        <h3>Passengers ({passengers.length})</h3>
        {passengers.length === 0 && <p className="muted">Abhi koi passenger register nahi hua.</p>}
        {passengers.map((p) => (
          <div className="row" key={p.id}>
            <div><strong>{p.name}</strong> <Stars value={p.rating} />
              <div className="muted">{p.phone}</div></div>
          </div>
        ))}
      </section>

      <section className="card">
        <h3>All rides ({data.rides.length})</h3>
        {data.rides.length === 0 && <p className="muted">Abhi koi ride nahi hui.</p>}
        {data.rides.map((r) => <RideCard key={r.id} ride={r} />)}
        <button className="btn ghost" onClick={async () => {
          try {
            const res = await fetch('/api/admin/export', {
              headers: { Authorization: `Bearer ${getToken()}` },
            });
            const blob = await res.blob();
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'transport-backup.json';
            a.click();
            URL.revokeObjectURL(a.href);
          } catch (e) { fail(e); }
        }}>Download backup (JSON)</button>
      </section>
    </>
  );
}
