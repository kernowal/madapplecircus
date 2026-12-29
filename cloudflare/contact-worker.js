/**
 * Contact form gatekeeper (Cloudflare Worker).
 *
 * Website form -> this Worker checks the CAPTCHA -> Apps Script emails the band.
 * It exists because the band's Google account blocks the permission the Apps Script would need
 * to check the CAPTCHA itself.
 *
 * This is a copy for reference: changes only go live when pasted into the Worker and deployed.
 *
 * Secrets (Worker > Settings > Variables and Secrets). Never put their values in this file:
 *   TURNSTILE_SECRET  Cloudflare Turnstile secret key
 *   AUTH_KEY          must match AUTH_KEY in the Apps Script's Script Properties
 *
 * Replies use the same { success, error } codes as apps-script/Code.gs.
 */
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbykaB4Bjp5bvaUv2Ioiq2cjMuUXXD0lxybKts4UtEslkmoujAZOEb-veEJqpHErOPgK/exec";
const ALLOWED_HOSTNAMES = ["madapplecircus.com", "www.madapplecircus.com"];
const FORWARDED_FIELDS = ["name", "email", "message", "mac_leave_blank"];
const MAX_REQUEST_BYTES = 50000;

export default {
  async fetch(request, env) {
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
