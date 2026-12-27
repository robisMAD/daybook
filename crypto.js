// Encryption with the browser's built-in Web Crypto.
// AES-GCM 256 with a new random IV every time; key from PBKDF2-SHA-256 with a random salt.
export const ITERATIONS = 600000;
export const MIN_PASSCODE = 6;
const enc = new TextEncoder(), dec = new TextDecoder();

export function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return btoa(s);
}
export function fromB64(s) {
  const b = atob(s), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export const newKdf = (iterations = ITERATIONS) => ({ name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toB64(crypto.getRandomValues(new Uint8Array(16))) });

/** The returned key cannot be read out, only used. The passcode itself is never stored. */
export async function deriveKey(passcode, kdf) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passcode.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: kdf.iterations, salt: fromB64(kdf.salt) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const header = (r) => enc.encode(JSON.stringify([r.format, r.kdf.name, r.kdf.hash, r.kdf.iterations, r.kdf.salt]));

export async function seal(key, kdf, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const rec = { format: 1, kdf: { ...kdf }, iv: toB64(iv), ct: '' };
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header(rec) }, key, enc.encode(JSON.stringify(data)));
  rec.ct = toB64(new Uint8Array(ct));
  return rec;
}

export class WrongPasscode extends Error {}

export async function open(key, rec) {
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(rec.iv), additionalData: header(rec) }, key, fromB64(rec.ct));
  } catch {
    // AES-GCM cannot tell these two apart, and neither do we.
    throw new WrongPasscode('Wrong passcode, or the data is damaged.');
  }
  return JSON.parse(dec.decode(plain));
}

/** Checks the outer shape before spending any effort on decrypting. */
export function checkSealed(r) {
  const b64 = (s) => typeof s === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
  if (!r || typeof r !== 'object' || r.format !== 1 || !r.kdf || r.kdf.name !== 'PBKDF2' || r.kdf.hash !== 'SHA-256'
    || !Number.isInteger(r.kdf.iterations) || r.kdf.iterations < 100000 || r.kdf.iterations > 5000000
    || !b64(r.kdf.salt) || !b64(r.iv) || !b64(r.ct) || fromB64(r.iv).length !== 12) throw new Error('This file is not a complete Daybook backup.');
  return r;
}
