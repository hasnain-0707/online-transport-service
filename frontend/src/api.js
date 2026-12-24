const BASE = import.meta.env.VITE_API_URL || '';

export function getToken() {
  return localStorage.getItem('ots_token') || '';
}
export function setToken(t) {
  if (t) localStorage.setItem('ots_token', t);
  else localStorage.removeItem('ots_token');
}

export async function api(path, options = {}) {
  const res = await fetch(BASE + path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Is the backend running?');
  return data;
}

export const rs = (n) => (n === null || n === undefined ? '—' : `Rs ${Number(n).toLocaleString('en-PK')}`);

export function waLink(phone, text) {
  const p = String(phone || '').replace(/[^\d]/g, '');
  if (!p) return null;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
