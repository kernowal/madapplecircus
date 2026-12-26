// Google Analytics, shared by every page. Only loads once someone has accepted cookies.
function cookiesAccepted() {
  return localStorage.getItem("cookieChoice") === "accepted";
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

if (cookiesAccepted()) loadGA();
