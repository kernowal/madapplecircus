// Cloudflare Worker that checks the CAPTCHA, then passes the message on (cloudflare/contact-worker.js)
const CONTACT_ENDPOINT = "https://mac-contact.macmusicmedia-803.workers.dev/";
// Cloudflare Turnstile site key (public). The CAPTCHA is off while this is empty.
const TURNSTILE_SITE_KEY = "0x4AAAAAAF_4dtdt886ekrfu";
const GIGS_ENDPOINT = `${CONTACT_ENDPOINT}gigs`; // the same Worker fetches our gigs from Bandsintown

/* ---------- Sections ---------- */
const sections = document.querySelectorAll(".section");
const home = document.getElementById("home");
const socialLinks = document.querySelector("footer");
const LINKABLE_SECTIONS = ["home", "gigs", "contact"]; // sections a #link can open

function showSection(id) {
  const target = LINKABLE_SECTIONS.includes(id) ? id : "home";
  sections.forEach(section => section.classList.toggle("hidden", section.id !== target));
  home.inert = socialLinks.inert = siteMenu.inert = false;
  if (target === "contact") loadCaptcha();
  if (target === "gigs") loadGigs();
  return target;
}

function showSectionFromUrl() {
  showSection(window.location.hash.substring(1));
}

// Moves keyboard and screen reader users to whatever has just opened
function focusSection(id) {
  const heading = document.querySelector(`#${id} h2`);
  (heading || burger).focus();
}

function closeSection(id) {
  const form = document.getElementById(id).querySelector("form");
  if (form) {
    form.reset();
    showStatus("");
  }
  showSection("home");
  if (window.location.hash !== "#home") history.pushState(null, "", "#home");
  focusSection("home");
}

// Cookie settings links are handled in cookies.js
document.querySelectorAll('a[href^="#"]:not([href="#cookie-settings"])').forEach(link => {
  link.addEventListener("click", e => {
    e.preventDefault();
    const hash = link.getAttribute("href");
    setMenu(false);
    focusSection(showSection(hash.substring(1)));
    if (window.location.hash !== hash) history.pushState(null, "", hash);
  });
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeSection(button.dataset.close));
});

window.addEventListener("popstate", showSectionFromUrl);
window.addEventListener("hashchange", showSectionFromUrl);

/* ---------- Escape key ---------- */
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  // Not the contact form: a stray key press shouldn't wipe a half-written message
  const open = document.querySelector("#thank-you-modal:not(.hidden), #gigs:not(.hidden)");
  if (open) closeSection(open.id);
});

/* ---------- Gigs ---------- */
const gigsList = document.getElementById("gigs-list");
const gigsStatus = document.getElementById("gigs-status");
let gigsRequested = false;

async function loadGigs() {
  if (gigsRequested) return;
  gigsRequested = true;
  gigsStatus.textContent = "LOADING GIGS...";
  try {
    const response = await fetch(GIGS_ENDPOINT);
    if (!response.ok) throw new Error(`Gigs replied ${response.status}`);
    const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
    const gigs = (await response.json()).gigs.filter(gig => gig.date >= today);
    gigsList.replaceChildren(...gigs.map(gigRow));
    gigsStatus.textContent = gigs.length ? "" : "NO GIGS ANNOUNCED RIGHT NOW. CHECK BACK SOON!";
  } catch (err) {
    gigsRequested = false; // try again next time it's opened
    gigsStatus.textContent = "SORRY, WE COULDN'T LOAD OUR GIGS. YOU CAN SEE THEM ON BANDSINTOWN BELOW.";
  }
}

function gigRow(gig) {
  const add = (parent, tag, className, text) => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const date = new Date(`${gig.date}T12:00:00Z`);
  const part = options => date.toLocaleDateString("en-GB", { timeZone: "UTC", ...options }).toUpperCase();
  const row = document.createElement("li");
  row.className = "gig";

  const when = add(row, "time", "gig-date", "");
  when.dateTime = gig.date;
  add(when, "span", "gig-day", part({ day: "numeric" }));
  const nextYear = date.getUTCFullYear() !== new Date().getFullYear();
  add(when, "span", "gig-month", ` ${part({ month: "short" })}${nextYear ? ` ${date.getUTCFullYear()}` : ""}`);

  const where = add(row, "div", "gig-where", "");
  const name = gig.title || gig.venue || "MAD APPLE CIRCUS";
  add(where, "h3", "gig-name", name);
  const place = [gig.venue, gig.city, gig.country].filter(text => text && text !== name && text !== "United Kingdom");
  add(where, "p", "gig-place", place.join(", "));

  const url = gig.soldOut ? gig.details || gig.tickets : gig.tickets || gig.details;
  const label = gig.soldOut ? "SOLD OUT" : gig.tickets ? "TICKETS" : "DETAILS";
  if (url) {
    const link = add(row, "a", gig.soldOut ? "gig-btn sold-out" : "gig-btn", label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `${label}: ${name}, ${part({ day: "numeric", month: "long" })}`);
  } else if (gig.soldOut) {
    add(row, "span", "gig-btn sold-out", label);
  }
  return row;
}

/* ---------- CAPTCHA (Cloudflare Turnstile) ---------- */
let captchaRequested = false;
let captchaWidget = null; // set once the widget is on the page and working

function loadCaptcha() {
  if (!TURNSTILE_SITE_KEY || captchaRequested) return;
  captchaRequested = true;

  window.onTurnstileLoad = () => {
    captchaWidget = turnstile.render("#contact-captcha", {
      sitekey: TURNSTILE_SITE_KEY,
      theme: "dark",
      size: "flexible",
      // If it breaks, still send: the Worker replies with an error that shows our email address
      "error-callback": () => { captchaWidget = null; }
    });
  };

  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";
  script.async = true;
  document.head.appendChild(script);
}

/* ---------- Contact form ---------- */
const contactForm = document.getElementById("contact-form");
const contactButton = document.getElementById("contact-btn");
const contactStatus = document.getElementById("contact-status");
let sending = false; // rather than disabling the button, which would lose keyboard users their place

// Keys match the error codes returned by the Worker and apps-script/Code.gs
const CONTACT_ERRORS = {
  invalid: "PLEASE CHECK YOUR NAME, EMAIL AND MESSAGE, THEN TRY AGAIN.",
  captcha: "WE COULDN'T CONFIRM YOU'RE HUMAN. PLEASE TRY AGAIN, OR EMAIL",
  rate_limited: "YOU'VE JUST SENT US A MESSAGE. PLEASE WAIT 5 MINUTES, OR EMAIL",
  busy: "WE CAN'T TAKE ANY MORE MESSAGES RIGHT NOW. PLEASE EMAIL",
  error: "SORRY, YOUR MESSAGE WASN'T SENT. PLEASE TRY AGAIN, OR EMAIL"
};

function showStatus(text) {
  contactStatus.textContent = text;
  if (text.endsWith("EMAIL")) {
    const link = document.createElement("a");
    link.href = "mailto:madapplecircus@gmail.com";
    link.textContent = "MADAPPLECIRCUS@GMAIL.COM";
    contactStatus.append(" ", link);
  }
}

contactForm.addEventListener("submit", async e => {
  e.preventDefault();
  if (sending) return;

  const token = captchaWidget === null ? "" : turnstile.getResponse(captchaWidget) || "";
  if (captchaWidget !== null && !token) {
    showStatus("PLEASE COMPLETE THE HUMAN CHECK ABOVE, THEN TRY AGAIN.");
    return;
  }

  const data = new FormData(contactForm);
  data.set("cf-turnstile-response", token);

  sending = true;
  contactButton.setAttribute("aria-disabled", "true");
  contactButton.textContent = "SENDING...";
  showStatus("");

  let result;
  try {
    const response = await fetch(CONTACT_ENDPOINT, { method: "POST", body: data });
    result = await response.json();
  } catch (err) {
    result = { success: false, error: "error" };
  }

  sending = false;
  contactButton.removeAttribute("aria-disabled");
  contactButton.textContent = "SEND MESSAGE";
  if (captchaWidget !== null) turnstile.reset(captchaWidget); // each token only works once

  if (result.success) {
    closeSection("contact");
    document.getElementById("thank-you-modal").classList.remove("hidden");
    home.inert = socialLinks.inert = siteMenu.inert = true;
    focusSection("thank-you-modal");
  } else {
    showStatus(CONTACT_ERRORS[result.error] || CONTACT_ERRORS.error);
  }
});

showSectionFromUrl();
