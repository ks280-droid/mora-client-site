// Loaded on every page: the phone menu, and the "prices through" date on the methodology page.
(() => {
  const $ = (id) => document.getElementById(id), menu = $("menu"), nav = $("nav");
  const show = (open) => { nav.classList.toggle("open", open); menu.setAttribute("aria-expanded", open); };
  menu.onclick = () => show(!nav.classList.contains("open"));
  menu.parentElement.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("open")) { show(false); menu.focus(); } });

  if ($("through")) fetch("data/risk.json").then((r) => r.json()).then((r) => ($("through").textContent = new Date(`${r.prices_through}T12:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }))).catch(() => { $("through").textContent = "Unavailable"; });
})();
