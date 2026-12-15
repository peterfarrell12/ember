// How one notification reaches one device: a browser through web push, an iPhone through Apple's service
// (APNs), an Android phone through Google's (Firebase Cloud Messaging). Plain JavaScript on WebCrypto, so the
// same code runs in the server function (Deno) and in the tests (Node), with no package to trust.
//
// Every sender answers { ok, gone, status }: `gone` means the device no longer takes notifications (the person
// turned them off, uninstalled the app, or the browser dropped the subscription), and its row is removed.
//
// What is sent is only what the notification shows: a title, a line, and where in Ember a tap goes. The
// words are made in the database (push_add in the migration), never here.

const te = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

/** @param {Uint8Array | ArrayBuffer} b */
export const b64u = (b) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
/** @param {string} s */
export const unb64u = (s) => {
  const t = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
/** @param {...Uint8Array} parts */
const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const hmac = async (key, data) =>
  new Uint8Array(
    await subtle().sign(
      "HMAC",
      await subtle().importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
      data,
    ),
  );
/** A PEM private key (PKCS #8) as bytes. @param {string} pem */
const pemBytes = (pem) =>
  unb64u(
    String(pem || "")
      .replace(/-----[^-]+-----/g, "")
      .replace(/\s+/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_"),
  );

/**
 * A signed token (JWT). ES256 for Apple and web push, RS256 for Google.
 * @param {object} header
 * @param {object} claims
 * @param {CryptoKey} key
 */
export async function jwt(header, claims, key) {
  const head = b64u(te.encode(JSON.stringify(header))) + "." + b64u(te.encode(JSON.stringify(claims)));
  const alg = header.alg === "RS256"
    ? { name: "RSASSA-PKCS1-v1_5" }
    : { name: "ECDSA", hash: "SHA-256" }; // WebCrypto gives r || s, the form a JWT wants
  return head + "." + b64u(await subtle().sign(alg, key, te.encode(head)));
}

/* ================= web push (RFC 8291 and RFC 8292) ================= */

/**
 * The payload sealed for one browser, so only that browser can read it (aes128gcm).
 * `salt` and `local` are for the tests; left out, they are made fresh each time, as they must be.
 * @param {Uint8Array} plain
 * @param {string} p256dh the browser's public key
 * @param {string} auth the browser's secret
 * @param {{ salt?: Uint8Array, local?: CryptoKeyPair }} [fix]
 */
export async function seal(plain, p256dh, auth, fix = {}) {
  const ua = unb64u(p256dh),
    secret = unb64u(auth),
    salt = fix.salt || globalThis.crypto.getRandomValues(new Uint8Array(16)),
    local = fix.local ||
      /** @type {CryptoKeyPair} */ (await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])),
    as = new Uint8Array(await subtle().exportKey("raw", local.publicKey)),
    uaKey = await subtle().importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []),
    shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256)),
    prkKey = await hmac(secret, shared),
    ikm = await hmac(prkKey, cat(te.encode("WebPush: info\0"), ua, as, new Uint8Array([1]))),
    prk = await hmac(salt, ikm),
    cek = (await hmac(prk, cat(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16),
    nonce = (await hmac(prk, cat(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12),
    key = await subtle().importKey("raw", cek, "AES-GCM", false, ["encrypt"]),
    body = new Uint8Array(
      await subtle().encrypt({ name: "AES-GCM", iv: nonce }, key, cat(plain, new Uint8Array([2]))),
    ),
    head = new Uint8Array(21);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = as.length;
  return cat(head, as, body);
}

/**
 * Ember's own key for web push, from its two halves.
 * @param {{ pub: string, d: string }} vapid pub: the public key (65 bytes); d: the private number
 */
export async function vapidKey(vapid) {
  const p = unb64u(vapid.pub);
  return subtle().importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), d: vapid.d, ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}

/** A new key for web push: the public half (65 bytes) and the private number, both base64url. */
export async function newVapid() {
  const k = /** @type {CryptoKeyPair} */ (await subtle().generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]));
  const jwk = await subtle().exportKey("jwk", k.privateKey);
  return { pub: b64u(await subtle().exportKey("raw", k.publicKey)), d: String(jwk.d) };
}

/**
 * @param {{ endpoint: string, p256dh: string, auth: string }} sub
 * @param {object} msg what the notification shows
 * @param {{ vapid: { pub: string, d: string }, key: CryptoKey, contact: string, fetch: typeof fetch, now: number, ttl?: number }} o
 */
export async function sendWeb(sub, msg, o) {
  const aud = new URL(sub.endpoint).origin,
    token = await jwt(
      { typ: "JWT", alg: "ES256" },
      { aud, exp: Math.floor(o.now / 1000) + 12 * 3600, sub: o.contact },
      o.key,
    ),
    body = await seal(te.encode(JSON.stringify(msg)), sub.p256dh, sub.auth);
  const res = await o.fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${token}, k=${o.vapid.pub}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(o.ttl ?? 86400),
      Urgency: "normal",
    },
    body,
  });
  return { ok: res.ok, gone: res.status === 404 || res.status === 410, status: res.status };
}

/* ================= Apple (APNs) ================= */

/** Apple's key from the .p8 file. @param {string} pem */
export const apnsKey = (pem) =>
  subtle().importKey("pkcs8", pemBytes(pem), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);

/**
 * @param {{ token: string }} sub
 * @param {{ title: string, body: string, url?: string, tag?: string }} msg
 * @param {{ team: string, keyId: string, key: CryptoKey, topic: string, fetch: typeof fetch, now: number, cache: { t?: string, at?: number }, sandbox?: boolean }} o
 */
export async function sendApns(sub, msg, o) {
  // Apple wants the same token reused for up to an hour, and refuses one renewed more than every 20 minutes
  if (!o.cache.t || o.now - (o.cache.at || 0) > 40 * 60 * 1000) {
    o.cache.t = await jwt({ alg: "ES256", kid: o.keyId }, { iss: o.team, iat: Math.floor(o.now / 1000) }, o.key);
    o.cache.at = o.now;
  }
  const host = o.sandbox ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  const res = await o.fetch(`https://${host}/3/device/${sub.token}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${o.cache.t}`,
      "apns-topic": o.topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(o.now / 1000) + 86400),
      "content-type": "application/json",
      // a newer notification about the same thing (the same conversation, the same group) takes the place of
      // the last on the phone instead of stacking under it. Apple allows 64 bytes
      ...(msg.tag ? { "apns-collapse-id": msg.tag.slice(0, 64) } : {}),
    },
    body: JSON.stringify({
      aps: { alert: { title: msg.title, body: msg.body }, sound: "default", "thread-id": msg.tag || "ember" },
      url: msg.url || "",
    }),
  });
  let reason = "";
  if (!res.ok) {
    try {
      reason = (await res.json()).reason || "";
    } catch (_) { /* no body */ }
  }
  return {
    ok: res.ok,
    // a token from a build signed for development, sent to the production service: try the other one
    wrongEnv: reason === "BadDeviceToken",
    gone: res.status === 410 || reason === "Unregistered",
    status: res.status,
  };
}

/* ================= Google (Firebase Cloud Messaging) ================= */

/**
 * An access token for Firebase, from the service account's file. Kept for 50 minutes.
 * @param {{ client_email: string, private_key: string, token_uri?: string }} sa
 * @param {{ fetch: typeof fetch, now: number, cache: { t?: string, at?: number } }} o
 */
export async function fcmToken(sa, o) {
  if (o.cache.t && o.now - (o.cache.at || 0) < 50 * 60 * 1000) return o.cache.t;
  const key = await subtle().importKey(
      "pkcs8",
      pemBytes(sa.private_key),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    ),
    iat = Math.floor(o.now / 1000),
    aud = sa.token_uri || "https://oauth2.googleapis.com/token",
    assertion = await jwt(
      { alg: "RS256", typ: "JWT" },
      {
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud,
        iat,
        exp: iat + 3600,
      },
      key,
    );
  const res = await o.fetch(aud, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  if (!res.ok) throw new Error("fcm_auth " + res.status);
  o.cache.t = (await res.json()).access_token;
  o.cache.at = o.now;
  return o.cache.t;
}

/**
 * @param {{ token: string }} sub
 * @param {{ title: string, body: string, url?: string, tag?: string }} msg
 * @param {{ sa: { project_id: string, client_email: string, private_key: string }, fetch: typeof fetch, now: number, cache: { t?: string, at?: number } }} o
 */
export async function sendFcm(sub, msg, o) {
  const access = await fcmToken(o.sa, o);
  const res = await o.fetch(`https://fcm.googleapis.com/v1/projects/${o.sa.project_id}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token: sub.token,
        notification: { title: msg.title, body: msg.body },
        data: { url: msg.url || "" },
        android: {
          priority: "high",
          ttl: "86400s",
          // the channel the app makes (push.js, ANDROID_CHANNEL) and the white mark for the status bar; without
          // the icon Android draws a grey square
          notification: { tag: msg.tag || "ember", channel_id: "ember", icon: "ic_stat_ember", color: "#0F3D2E" },
        },
      },
    }),
  });
  let code = "";
  if (!res.ok) {
    try {
      const e = (await res.json()).error || {};
      code = ((e.details || []).find((d) => d.errorCode) || {}).errorCode || e.status || "";
    } catch (_) { /* no body */ }
  }
  return { ok: res.ok, gone: res.status === 404 || code === "UNREGISTERED", status: res.status };
}
