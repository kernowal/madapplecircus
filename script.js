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
  home.inert = socialLinks.inert = false;
  if (target === "contact") loadCaptcha();
  if (target === "gigs") loadGigs();
  return target;
}

function showSectionFromUrl() {
  const id = window.location.hash.substring(1);
  showSection(id);
  if (id === "cookie-settings") showBanner();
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

document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener("click", e => {
    e.preventDefault();
    const hash = link.getAttribute("href");
    setMenu(false);
    if (hash === "#cookie-settings") {
      showBanner();
      document.getElementById("cookie-decline").focus();
      return;
    }
    focusSection(showSection(hash.substring(1)));
    if (window.location.hash !== hash) history.pushState(null, "", hash);
  });
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeSection(button.dataset.close));
});

window.addEventListener("popstate", showSectionFromUrl);
window.addEventListener("hashchange", showSectionFromUrl);

/* ---------- Menu ---------- */
const burger = document.getElementById("burger");
const sidenav = document.getElementById("sidenav");

function setMenu(open) {
  sidenav.classList.toggle("open", open);
  burger.classList.toggle("open", open);
  document.getElementById("mac-logo").classList.toggle("nav-open", open);
  burger.setAttribute("aria-expanded", open);
}

burger.addEventListener("click", () => setMenu(!sidenav.classList.contains("open")));

document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (sidenav.classList.contains("open")) {
    setMenu(false);
    burger.focus();
    return;
  }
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

  const url = gig.tickets || gig.details;
  if (gig.soldOut) {
    add(row, "span", "gig-sold-out", "SOLD OUT");
  } else if (url) {
    const link = add(row, "a", "gig-btn", gig.tickets ? "TICKETS" : "DETAILS");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `${link.textContent}: ${name}, ${part({ day: "numeric", month: "long" })}`);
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
  if (contactButton.disabled) return;

  const token = captchaWidget === null ? "" : turnstile.getResponse(captchaWidget) || "";
  if (captchaWidget !== null && !token) {
    showStatus("PLEASE COMPLETE THE HUMAN CHECK ABOVE, THEN TRY AGAIN.");
    return;
  }

  const data = new FormData(contactForm);
  data.set("cf-turnstile-response", token);

  contactButton.disabled = true;
  contactButton.textContent = "SENDING...";
  showStatus("");

  let result;
  try {
    const response = await fetch(CONTACT_ENDPOINT, { method: "POST", body: data });
    result = await response.json();
  } catch (err) {
    result = { success: false, error: "error" };
  }

  contactButton.disabled = false;
  contactButton.textContent = "SEND MESSAGE";
  if (captchaWidget !== null) turnstile.reset(captchaWidget); // each token only works once

  if (result.success) {
    closeSection("contact");
    document.getElementById("thank-you-modal").classList.remove("hidden");
    home.inert = socialLinks.inert = true;
    focusSection("thank-you-modal");
  } else {
    showStatus(CONTACT_ERRORS[result.error] || CONTACT_ERRORS.error);
  }
});

/* ---------- Cookie banner ---------- */
const banner = document.getElementById("cookie-banner");

// Keeps the logo and social icons clear of the banner, whatever its height
new ResizeObserver(() => {
  document.documentElement.style.setProperty("--banner-height", `${banner.offsetHeight}px`);
}).observe(banner);

function cookiesAccepted() {
  return localStorage.getItem("cookiesAccepted") === "true";
}

function showBanner() {
  banner.style.display = "flex";
}

function saveCookieChoice(accepted) {
  const hadAccepted = cookiesAccepted();
  localStorage.setItem("cookiesAccepted", accepted);
  banner.style.display = "none";
  history.replaceState(null, "", window.location.hash === "#cookie-settings" ? "#home" : window.location.href);

  if (accepted && !hadAccepted) {
    loadGA();
  } else if (!accepted && hadAccepted) {
    // Remove the analytics cookies, then reload so nothing already loaded keeps running
    document.cookie.split("; ").map(c => c.split("=")[0]).filter(name => name.startsWith("_ga")).forEach(name => {
      document.cookie = `${name}=; Max-Age=0; path=/`;
      document.cookie = `${name}=; Max-Age=0; path=/; domain=${window.location.hostname}`;
    });
    window.location.reload();
  }
}

document.getElementById("cookie-accept").addEventListener("click", () => saveCookieChoice(true));
document.getElementById("cookie-decline").addEventListener("click", () => saveCookieChoice(false));

// Only called after consent
function loadGA() {
  const gaScript = document.createElement("script");
  gaScript.src = "https://www.googletagmanager.com/gtag/js?id=G-076LPQ12GX";
  gaScript.async = true;
  document.head.appendChild(gaScript);

  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag("js", new Date());
  gtag("config", "G-076LPQ12GX");
}

// The banner itself is shown by the inline script in index.html
if (cookiesAccepted()) loadGA();

showSectionFromUrl();
