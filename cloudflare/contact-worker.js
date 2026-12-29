/**
 * Contact form gatekeeper and gig list (Cloudflare Worker).
 *
 * POST /     Website form -> this Worker checks the CAPTCHA -> Apps Script emails the band.
 * GET /gigs  Upcoming gigs from Bandsintown, so the key stays private and visitors never contact Bandsintown.
 *
 * The form comes through here because the band's Google account blocks the permission the Apps Script would need
 * to check the CAPTCHA itself.
 *
 * This is a copy for reference: changes only go live when pasted into the Worker and deployed.
 *
 * Secrets (Worker > Settings > Variables and Secrets). Never put their values in this file:
 *   TURNSTILE_SECRET  Cloudflare Turnstile secret key
 *   AUTH_KEY          must match AUTH_KEY in the Apps Script's Script Properties
 *   BANDSINTOWN_KEY   API key from Bandsintown for Artists > Settings > General
 *
 * Contact form replies use the same { success, error } codes as apps-script/Code.gs.
 */
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbykaB4Bjp5bvaUv2Ioiq2cjMuUXXD0lxybKts4UtEslkmoujAZOEb-veEJqpHErOPgK/exec";
const ALLOWED_HOSTNAMES = ["madapplecircus.com", "www.madapplecircus.com"];
const FORWARDED_FIELDS = ["name", "email", "message", "mac_leave_blank"];
const MAX_REQUEST_BYTES = 50000;
const GIGS_URL = "https://rest.bandsintown.com/artists/id_1832686/events";
const GIGS_FRESH_MS = 10 * 60 * 1000;

export default {
  async fetch(request, env) {
    if (request.method === "GET" && new URL(request.url).pathname === "/gigs") return gigsResponse(env);

    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_HOSTNAMES.some(host => origin === `https://${host}`);
    const reply = (body, status = 200) => Response.json(body, {
      status,
      headers: { "Vary": "Origin", ...(allowed && { "Access-Control-Allow-Origin": origin }) }
    });
    const reject = (code, reason) => {
      console.log(`Rejected submission: ${reason}`);
      return reply({ success: false, error: code });
    };

    if (request.method !== "POST" || !allowed) return reply({ success: false, error: "error" }, 403);
    if (!env.TURNSTILE_SECRET || !env.AUTH_KEY) return reject("error", "TURNSTILE_SECRET or AUTH_KEY is not set");
    if (Number(request.headers.get("Content-Length")) > MAX_REQUEST_BYTES) return reject("invalid", "too large");

    try {
      const form = await request.formData();
      const token = form.get("cf-turnstile-response");
      if (!await passesCaptcha(token, request, env)) return reject("captcha", "captcha failed");

      const fields = new URLSearchParams({ auth_key: env.AUTH_KEY });
      for (const field of FORWARDED_FIELDS) fields.set(field, form.get(field) || "");

      const response = await fetch(APPS_SCRIPT_URL, { method: "POST", body: fields });
      const result = await response.json();
      if (result.success === true) return reply({ success: true });
      return reject(result.error || "error", `Apps Script said ${result.error}`);
    } catch (err) {
      return reject("error", err.message);
    }
  }
};

async function passesCaptcha(token, request, env) {
  if (!token) return false;
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({
      secret: env.TURNSTILE_SECRET,
      response: token,
      remoteip: request.headers.get("CF-Connecting-IP") || ""
    })
  });
  const result = await response.json();
  if (!result.success) console.log(`Turnstile said: ${(result["error-codes"] || []).join(", ")}`);
  return result.success === true && ALLOWED_HOSTNAMES.includes(result.hostname);
}

/* ---------- Gigs ---------- */
let savedGigs = null; // { gigs, time }: saves asking Bandsintown every time, and covers for it if it's down

async function gigsResponse(env) {
  // Public information, so any site can read it (this also makes local testing work)
  const headers = { "Access-Control-Allow-Origin": "*" };
  try {
    if (!savedGigs || Date.now() - savedGigs.time > GIGS_FRESH_MS) {
      savedGigs = { gigs: await fetchGigs(env), time: Date.now() };
    }
  } catch (err) {
    console.log(`Could not load gigs: ${err.message}`);
    if (!savedGigs) return Response.json({ error: "error" }, { status: 502, headers });
  }
  return Response.json({ gigs: savedGigs.gigs }, { headers: { ...headers, "Cache-Control": "public, max-age=300" } });
}

async function fetchGigs(env) {
  if (!env.BANDSINTOWN_KEY) throw new Error("BANDSINTOWN_KEY is not set");
  const query = new URLSearchParams({ app_id: env.BANDSINTOWN_KEY, date: "upcoming" });
  const response = await fetch(`${GIGS_URL}?${query}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Bandsintown replied ${response.status}`);
  const events = await response.json();
  if (!Array.isArray(events)) throw new Error("Bandsintown sent something unexpected");
  return events.map(toGig).filter(gig => gig.date).sort((a, b) => a.date.localeCompare(b.date));
}

function toGig(event) {
  const venue = event.venue || {};
  const offers = event.offers || [];
  const tickets = offers.find(offer => offer.type === "Tickets") || offers[0] || {};
  return {
    date: (/^\d{4}-\d{2}-\d{2}/.exec(event.datetime || event.starts_at) || [""])[0],
    title: event.title || "",
    venue: venue.name || "",
    city: venue.city || "",
    country: venue.country || "",
    tickets: webLink(tickets.url),
    details: webLink(event.url),
    soldOut: event.sold_out === true || /sold.?out/i.test(tickets.status || "")
  };
}

function webLink(url) {
  if (!/^https?:\/\//i.test(url || "") || !URL.canParse(url)) return "";
  const link = new URL(url);
  if (!link.searchParams.has("app_id")) return url;
  link.searchParams.delete("app_id"); // Bandsintown puts our private key in its links
  return link.href;
}
