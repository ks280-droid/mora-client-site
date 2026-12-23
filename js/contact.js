// Contact form. It stays hidden until CONTACT_ENDPOINT is set in config.js.
(() => {
  const $ = (id) => document.getElementById(id), { config } = RS;

  if ($("contactForm") && config.CONTACT_ENDPOINT) {
    const f = $("contactForm"); f.hidden = false;
    f.onsubmit = async (e) => {
      e.preventDefault(); const b = f.querySelector("button"), out = $("formStatus"), data = Object.fromEntries(new FormData(f)); b.disabled = true;
      const say = (t, bad) => (out.innerHTML = `<p class="msg${bad ? " err" : ""}">${t}</p>`);
      try { const r = await fetch(config.CONTACT_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }); if (!r.ok) throw 0; f.reset(); say("Your message has been sent."); }
      catch { say(`Your message didn't send. Please email ${config.contact.email} or call ${config.contact.phone}.`, true); }
      b.disabled = false;
    };
  }
})();
