// The burger menu, shared by every page
const siteMenu = document.getElementById("site-menu");
const burger = document.getElementById("burger");
const sidenav = document.getElementById("sidenav");

function setMenu(open) {
  sidenav.classList.toggle("open", open);
  burger.classList.toggle("open", open);
  document.body.classList.toggle("menu-open", open);
  burger.setAttribute("aria-expanded", open);
}

function menuIsOpen() {
  return sidenav.classList.contains("open");
}

burger.addEventListener("click", () => setMenu(!menuIsOpen()));

document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !menuIsOpen()) return;
  setMenu(false);
  burger.focus();
  e.stopImmediatePropagation(); // only close the menu, not the panel behind it
});

// Close it when someone clicks, taps or tabs away
document.addEventListener("pointerdown", e => {
  if (menuIsOpen() && !siteMenu.contains(e.target)) setMenu(false);
});

siteMenu.addEventListener("focusout", e => {
  if (e.relatedTarget && !siteMenu.contains(e.relatedTarget)) setMenu(false);
});
