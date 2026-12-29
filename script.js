const CONTACT_ENDPOINT = "https://script.google.com/macros/s/AKfycbykaB4Bjp5bvaUv2Ioiq2cjMuUXXD0lxybKts4UtEslkmoujAZOEb-veEJqpHErOPgK/exec";
// Filters out stray internet traffic. Public, so it must match AUTH_KEY in the Apps Script but isn't a secret.
const CONTACT_AUTH_KEY = "5d4900c6b40444859cd06e71d1aee32f";
// Cloudflare Turnstile site key (public). The CAPTCHA is off while this is empty: the band's Google
// account blocks the permission the Apps Script needs to check it.
const TURNSTILE_SITE_KEY = "";

/* ---------- Sections ---------- */
const sections = document.querySelectorAll(".section");
const LINKABLE_SECTIONS = ["home", "contact"]; // sections a #link can open

function showSection(id) {
  const target = LINKABLE_SECTIONS.includes(id) ? id : "home";
  sections.forEach(section => section.classList.toggle("hidden", section.id !== target));
  if (target === "contact") loadCaptcha();
}

function showSectionFromUrl() {
  showSection(window.location.hash.substring(1));
}

function closeSection(id) {
  const form = document.getElementById(id).querySelector("form");
  if (form) {
    form.reset();
    showStatus("");
  }
  showSection("home");
  if (window.location.hash !== "#home") history.pushState(null, "", "#home");
}

document.querySelectorAll('.nav-btn[href^="#"]').forEach(link => {
  link.addEventListener("click", e => {
    e.preventDefault();
    const hash = link.getAttribute("href");
    showSection(hash.substring(1));
    if (window.location.hash !== hash) history.pushState(null, "", hash);
  });
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeSection(button.dataset.close));
});

window.addEventListener("popstate", showSectionFromUrl);

/* ---------- Menu ---------- */
const burger = document.getElementById("burger");

burger.addEventListener("click", () => {
  const isOpen = document.getElementById("sidenav").classList.toggle("open");
  burger.classList.toggle("open", isOpen);
  document.getElementById("mac-logo").classList.toggle("nav-open", isOpen);
  burger.setAttribute("aria-expanded", isOpen);
});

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
      // If it breaks, let the message go: the Apps Script decides whether a CAPTCHA is required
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

// Keys match the error codes returned by apps-script/Code.gs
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
  data.set("auth_key", CONTACT_AUTH_KEY);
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

function saveCookieChoice(accepted) {
  localStorage.setItem("cookiesAccepted", accepted);
  banner.style.display = "none";
  if (accepted) loadGA();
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
if (localStorage.getItem("cookiesAccepted") === "true") loadGA();

showSectionFromUrl();
