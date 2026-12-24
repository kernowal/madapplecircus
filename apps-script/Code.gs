/**
 * Contact form handler for madapplecircus.com (Google Apps Script web app).
 *
 * This is a copy for reference: changes only go live when pasted into the Apps Script
 * editor and deployed (Deploy > Manage deployments > edit > New version).
 *
 * Script Properties (Project Settings). Never put their values in this file:
 *   AUTH_KEY          must match CONTACT_AUTH_KEY in script.js
 *   TURNSTILE_SECRET  Cloudflare Turnstile secret key
 *   REQUIRE_CAPTCHA   "true" to reject messages that fail the CAPTCHA
 *
 * Every rejection returns { success: false, error: code }, so nobody is told their message
 * was sent when it wasn't. The codes match CONTACT_ERRORS in script.js.
 */
const INBOX = "madapplecircus@gmail.com";
const ALLOWED_HOSTNAMES = ["madapplecircus.com", "www.madapplecircus.com"];
const MAX_LENGTH = { name: 100, email: 254, message: 5000 };
const MAX_PER_HOUR = 20;
const REPEAT_WAIT_SECONDS = 300; // one message per address per 5 minutes

function doPost(e) {
  try {
    const p = e.parameter;
    const props = PropertiesService.getScriptProperties();

    // 1. Auth key: turns away stray internet traffic
    const expected = props.getProperty("AUTH_KEY");
    if (!expected) console.error("AUTH_KEY is not set in Script Properties");
    if (!expected || p.auth_key !== expected) return reject("error", "bad or missing auth_key");

    // 2. Hidden trap field ("company" is the old name)
    if ((p.mac_leave_blank || p.company || "").trim()) return reject("error", "trap field filled");

    // 3. Fields
    const name = (p.name || "").trim();
    const email = (p.email || "").trim();
    const message = (p.message || "").trim();
    if (!isValid(name, email, message)) return reject("invalid", "invalid fields");

    // 4. CAPTCHA
    if (!passesCaptcha(p["cf-turnstile-response"], props.getProperty("TURNSTILE_SECRET"))) {
      if (props.getProperty("REQUIRE_CAPTCHA") === "true") return reject("captcha", "captcha failed");
      console.log("CAPTCHA not passed, but REQUIRE_CAPTCHA is off");
    }

    // 5. Limits, then send
    return sendWithinLimits(name, email, message);

  } catch (err) {
    console.error(err);
    return respond({ success: false, error: "error" });
  }
}

function isValid(name, email, message) {
  return name !== "" && message !== "" &&
    name.length <= MAX_LENGTH.name &&
    email.length <= MAX_LENGTH.email &&
    message.length <= MAX_LENGTH.message &&
    /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(email);
}

function passesCaptcha(token, secret) {
  if (!token || !secret) return false;
  try {
    const response = UrlFetchApp.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "post",
      payload: { secret: secret, response: token },
      muteHttpExceptions: true
    });
    const result = JSON.parse(response.getContentText());
    return result.success === true && ALLOWED_HOSTNAMES.includes(result.hostname);
  } catch (err) {
    console.error(err);
    return false;
  }
}

function sendWithinLimits(name, email, message) {
  // One at a time, so simultaneous messages are counted properly
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const hourKey = "hour_" + Math.floor(Date.now() / 3600000);
    const senderKey = "rl_" + Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email.toLowerCase())
    );

    if (cache.get(senderKey)) return reject("rate_limited", "repeat sender");
    const sentThisHour = Number(cache.get(hourKey) || 0);
    if (sentThisHour >= MAX_PER_HOUR) return reject("busy", "hourly cap reached");
    if (MailApp.getRemainingDailyQuota() < 1) return reject("busy", "daily email quota used up");

    const subject = (looksLikeSpam(name, message) ? "[Possible spam] " : "") + "New Contact Form Submission";
    const body =
      "Name: " + name + "\n" +
      "Email: " + email + "\n" +
      "Message:\n" + message;

    MailApp.sendEmail(INBOX, subject, body, { replyTo: email, name: "MAC website query" });

    // The email has gone, so a problem here must not be reported as a failure
    try {
      cache.put(senderKey, "1", REPEAT_WAIT_SECONDS);
      cache.put(hourKey, String(sentThisHour + 1), 3600);
    } catch (err) {
      console.error(err);
    }
    return respond({ success: true });
  } finally {
    lock.releaseLock();
  }
}

// Only labels the email. Messages are never thrown away because of what they say.
function looksLikeSpam(name, message) {
  const link = /https?:\/\/|www\./gi;
  return (message.match(link) || []).length > 2 || name.search(link) !== -1;
}

function reject(code, reason) {
  console.log("Rejected submission: " + reason); // visible under Executions
  return respond({ success: false, error: code });
}

function respond(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
