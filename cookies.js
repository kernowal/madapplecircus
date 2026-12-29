// The cookie question and Google Analytics, shared by every page.
// Loaded at the top of <body>, so the banner is in place before the first paint and nothing jumps.
document.body.insertAdjacentHTML("beforeend", `
  <div id="cookie-banner" class="cookie-banner" role="region" aria-label="Cookie choice">
    <p>WE'D LIKE TO USE ANALYTICS COOKIES TO SEE HOW OUR WEBSITE IS USED. IS THAT OK? <a href="/privacy.html" target="_blank">PRIVACY POLICY</a>.</p>
    <div class="cookie-buttons">
      <button type="button" id="cookie-decline">DECLINE</button>
      <button type="button" id="cookie-accept">ACCEPT</button>
    </div>
  </div>`);

const banner = document.getElementById("cookie-banner");
const cookieDecline = document.getElementById("cookie-decline");

/* ---------- Banner ---------- */
// Lets each page keep its content clear of the banner, whatever its height
function saveBannerHeight() {
  document.documentElement.style.setProperty("--banner-height", `${banner.offsetHeight}px`);
}

function showBanner() {
  banner.style.display = "flex";
  saveBannerHeight();
}

function saveCookieChoice(accepted) {
  const hadAccepted = cookiesAccepted();
  localStorage.setItem("cookiesAccepted", accepted);
  banner.style.display = "none";
  document.getElementById("burger")?.focus(); // the button that had focus has just gone
  if (window.location.hash === "#cookie-settings") history.replaceState(null, "", window.location.pathname);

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

new ResizeObserver(saveBannerHeight).observe(banner);
cookieDecline.addEventListener("click", () => saveCookieChoice(false));
document.getElementById("cookie-accept").addEventListener("click", () => saveCookieChoice(true));

// "Cookie settings" links open the banner on the page you're already on
document.addEventListener("click", e => {
  if (!e.target.closest('a[href="#cookie-settings"]')) return;
  e.preventDefault();
  setMenu(false);
  showBanner();
  cookieDecline.focus();
});

/* ---------- Google Analytics: only loads once someone has accepted cookies ---------- */
function cookiesAccepted() {
  return localStorage.getItem("cookiesAccepted") === "true";
}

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

if (localStorage.getItem("cookiesAccepted") === null || window.location.hash === "#cookie-settings") showBanner();
if (cookiesAccepted()) loadGA();
