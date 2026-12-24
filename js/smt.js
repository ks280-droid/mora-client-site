// Popup that asks us to retrieve usage data from Smart Meter Texas (SMT).
// With RS.config.SMT_ENDPOINT set, details go only to that address, in the request body.
// With it blank, nothing is sent: the visitor reviews the details, copies them and emails them to us.
// Nothing is stored, logged or put in a web address or email link. Add #smt to a page address to open the popup.
(() => {
  // The floating button is added here so every page shares one copy. It goes before the footer because smt.css spaces the footer that follows it.
  document.querySelector("footer")?.insertAdjacentHTML("beforebegin", `<a class="smt-float" data-smt-open href="contact.html?202612241230"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2ZM7 8h10M7 12h6"/></svg>Request my usage data</a>`);

  const config = window.RS && RS.config, openers = document.querySelectorAll("[data-smt-open]");
  if (!config || !openers.length || !window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal) return; // the links still go to the contact page

  const MAX = 50, TITLE = "Smart Meter Texas request", c = config.contact, endpoint = String(config.SMT_ENDPOINT || "").trim();
  const CONSENT = "I’m the customer or their authorized representative. I ask Red Shield Consulting to request access to these meters’ usage data through Smart Meter Texas and use it to prepare my MORA report.";
  const tel = `<a href="tel:+1${c.phone.replace(/\D/g, "")}">${c.phone}</a>`, mail = `<a href="mailto:${c.email}">${c.email}</a>`;
  const draft = `mailto:${c.email}?subject=${encodeURIComponent("Smart Meter Texas data request")}`; // never add details here

  const sendLabel = endpoint ? "Send request" : "Review request";

  const steps = `<p>${endpoint ? "Send us your meter details" : "Fill in your details, then copy and email the request to us"} for a MORA report. Smart Meter Texas will email you for approval before we can access your usage.</p>
<p class="hint"><strong>Never share your password.</strong>${endpoint ? "" : " This form doesn’t send or save your details."}</p>`;
  const field = (id, name, label, attrs, hint = "", type = "text") => `<div><label for="${id}">${label}</label><input type="${type}" id="${id}" name="${name}" aria-describedby="${hint ? id + "-hint " : ""}${id}-err" ${attrs}>${hint ? `<span class="hint" id="${id}-hint">${hint}</span>` : ""}<span class="smt-err" id="${id}-err"></span></div>`;

  const formHtml = `${steps}
<form id="smtForm" method="post" novalidate><div class="grid">
${field("smt-name", "fullName", "Full name", 'autocomplete="name" maxlength="120" required')}
${field("smt-email", "email", "Email", 'autocomplete="email" maxlength="254" required', "Use the email that should receive the approval request.", "email")}
${field("smt-company", "company", "Company (optional)", 'autocomplete="organization" maxlength="160"')}
${field("smt-provider", "retailProvider", "Current retail electric provider", 'autocomplete="off" maxlength="120" required', "The company that sends your electricity bill.")}
<label class="trap" aria-hidden="true">Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
<fieldset class="smt-meters"><legend>Meters</legend><p>Both numbers are usually on your electricity bill. Add each meter you want in the report.</p><div id="smtMeters"></div>
<button type="button" class="quiet smt-add" id="smtAdd">Add another meter</button></fieldset>
<label class="smt-consent" for="smt-consent"><input type="checkbox" id="smt-consent" name="consent" aria-describedby="smt-consent-err" required><span>${CONSENT}</span></label><span class="smt-err" id="smt-consent-err"></span>
<div id="smtStatus" role="alert"></div>
<div class="actions"><button class="btn" id="smtSend">${sendLabel}</button><span>Prefer to talk? Call ${tel}</span></div></form><div id="smtReview" hidden></div>`;

  const reviewHtml = `<p><strong>Your request hasn’t been sent yet.</strong> To send it:</p>
<ol><li>Check the details below, then copy the request.</li><li>Open an email to ${c.name} at ${mail}.</li><li>The email opens with only a subject line, so paste the request in and send it.</li></ol>
<label for="smtText">Your request</label><textarea id="smtText" readonly spellcheck="false"></textarea>
<div class="actions"><button type="button" class="btn" id="smtCopy">Copy request</button><a class="btn line" href="${draft}">Open email</a><button type="button" class="quiet" id="smtEdit">Edit details</button></div>
<div id="smtCopied" role="status"></div>
<p class="hint">If you’d rather not email these details, call ${tel}.</p>
<p>After we get your email, we’ll request access. Smart Meter Texas will then email you separately, and we can’t get your data until you approve that email.</p>`;

  const dlg = document.createElement("dialog"); dlg.className = "smt"; dlg.setAttribute("aria-labelledby", "smtTitle");
  dlg.innerHTML = `<div class="smt-head"><h2 id="smtTitle" tabindex="-1" autofocus>${TITLE}</h2><button type="button" class="smt-close">Close</button></div><div class="smt-body"></div>`;
  document.body.append(dlg);
  const body = dlg.querySelector(".smt-body"), title = dlg.querySelector("#smtTitle"), $ = (id) => document.getElementById(id);
  let sending = false, dirty = false, lastKey = "", requestId = "", serial = 0, opener = null;

  // ---- meters
  const rows = () => [...body.querySelectorAll(".smt-meter")];
  function renumber() {
    const all = rows(); $("smtAdd").hidden = all.length >= MAX;
    all.forEach((r, i) => { r.querySelector("legend").textContent = `Meter ${i + 1}`; const b = r.querySelector(".smt-remove"); b.hidden = all.length === 1; b.setAttribute("aria-label", `Remove meter ${i + 1}`); });
  }
  function addMeter() {
    const n = ++serial, r = document.createElement("fieldset"); r.className = "smt-meter";
    r.innerHTML = `<legend></legend><button type="button" class="quiet smt-remove">Remove</button><div class="grid">
${field(`smt-esi-${n}`, "esiId", "ESI ID", 'inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="40" required', "17 or 22 digits")}
${field(`smt-num-${n}`, "meterNumber", "Meter number", 'autocomplete="off" spellcheck="false" maxlength="40" required')}</div>`;
    r.querySelector(".smt-remove").onclick = () => { const all = rows(), i = all.indexOf(r); r.remove(); dirty = true; renumber(); const left = rows(); left[Math.min(i, left.length - 1)].querySelector("input").focus(); };
    $("smtMeters").append(r); renumber(); return r;
  }

  // ---- checks
  function mark(input, text) { $(input.id + "-err").textContent = text; if (text) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); }
  const clean = (input) => input.name === "esiId" ? input.value.replace(/[\s-]/g, "") : input.value.trim();
  function problem(input) {
    const v = clean(input);
    if (input.name === "consent") return input.checked ? "" : "Check this box to continue.";
    if (input.required && !v) return { fullName: "Enter your full name.", email: "Enter your email address.", retailProvider: "Enter your retail electric provider.", esiId: "Enter the ESI ID.", meterNumber: "Enter the meter number." }[input.name];
    if (input.name === "email" && (!input.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) return "Enter a full email address, such as name@example.com.";
    if (input.name === "esiId") {
      if (!/^(\d{17}|\d{22})$/.test(v)) return "An ESI ID has 17 or 22 digits. Check the number on your bill.";
      if ([...body.querySelectorAll("[name=esiId]")].find((x) => clean(x) === v) !== input) return "This ESI ID is already listed above.";
    }
    if (input.name === "meterNumber" && !/^[A-Za-z0-9-]+$/.test(v)) return "Use only letters, numbers and hyphens.";
    return "";
  }
  const inputs = () => [...$("smtForm").querySelectorAll("input:not([name=website])")];

  // ---- review and copy, when there is no endpoint
  function review(d) {
    const box = $("smtReview"), lines = ["Smart Meter Texas data request", "", `Full name: ${d.fullName}`, `Email: ${d.email}`];
    if (d.company) lines.push(`Company: ${d.company}`);
    lines.push(`Current retail electric provider: ${d.retailProvider}`);
    d.meters.forEach((m, i) => lines.push("", `Meter ${i + 1}`, `ESI ID: ${m.esiId}`, `Meter number: ${m.meterNumber}`));
    lines.push("", `Consent: ${d.consentText}`);
    box.innerHTML = reviewHtml; const text = $("smtText"); text.value = lines.join("\n"); text.rows = Math.min(lines.length + 3, 16);
    [...body.children].forEach((x) => (x.hidden = x !== box)); title.textContent = "Review your request"; dlg.scrollTop = 0; title.focus();
    $("smtEdit").onclick = () => { box.innerHTML = ""; [...body.children].forEach((x) => (x.hidden = x === box)); title.textContent = TITLE; dlg.scrollTop = 0; title.focus(); };
    $("smtCopy").onclick = async () => {
      let ok = false; try { await navigator.clipboard.writeText(text.value); ok = true; } catch { text.focus(); text.select(); try { ok = document.execCommand("copy"); } catch { /* shown below */ } if (ok) $("smtCopy")?.focus(); }
      const out = $("smtCopied"); if (out) out.innerHTML = ok ? `<p class="msg">Copied, but not sent yet. Paste it into an email to ${mail} and send it.</p>` : `<p class="msg err">Your browser didn’t allow copying. The request is selected above, so copy it from there.</p>`;
    };
  }

  // ---- send
  function newId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0")).join("");
  }
  async function submit(e) {
    e.preventDefault(); if (sending) return;
    const f = $("smtForm"), status = $("smtStatus"), button = $("smtSend"); status.innerHTML = "";
    let first = null; for (const i of inputs()) { const p = problem(i); mark(i, p); if (p && !first) first = i; }
    if (first) { first.focus(); return; }
    const val = (n) => clean(f.elements[n]);
    const details = { fullName: val("fullName"), email: val("email"), company: val("company"), retailProvider: val("retailProvider"),
      meters: rows().map((r) => ({ esiId: clean(r.querySelector("[name=esiId]")), meterNumber: clean(r.querySelector("[name=meterNumber]")) })), consent: true, consentText: CONSENT, website: f.elements.website.value };
    if (!endpoint) return review(details);
    const key = JSON.stringify(details); if (key !== lastKey) { lastKey = key; requestId = newId(); } // a retry of the same details keeps its ID
    const controls = [...f.querySelectorAll("input,button")], stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
    sending = true; button.textContent = "Sending…"; f.setAttribute("aria-busy", "true"); controls.forEach((x) => (x.disabled = true)); title.focus({ preventScroll: true }); status.textContent = "Sending your request…";
    let ok = false;
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ version: 1, requestType: "smt_assisted_retrieval", requestId, ...details }),
        credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", redirect: "error", signal: stop.signal });
      const reply = await r.json(); ok = r.ok && !!reply && reply.ok === true;
    } catch { /* shown below */ }
    clearTimeout(timer); sending = false;
    if (!dlg.open) dlg.showModal(); // a browser can force the popup shut; always show the outcome
    if (ok) {
      dirty = false; lastKey = requestId = "";
      body.innerHTML = `<p class="sum">We have your details. The next step is an approval email from Smart Meter Texas.</p><p>We’ll request access to your usage data. Smart Meter Texas will then email you separately, and we can’t get your data until you approve that email.</p><p>Questions? Call ${tel} or email ${mail}.</p><div class="actions"><button type="button" class="btn" id="smtDone">Done</button></div>`;
      $("smtDone").onclick = finish; title.textContent = "Request received"; dlg.scrollTop = 0; title.focus(); return;
    }
    controls.forEach((x) => (x.disabled = false)); f.removeAttribute("aria-busy"); button.textContent = sendLabel;
    status.innerHTML = `<p class="msg err">We couldn’t confirm that your request was received. Your details are still here, so you can try again. You can also call ${tel} or email ${mail}.</p>`;
    button.focus(); status.scrollIntoView({ block: "nearest" });
  }

  // ---- open and close
  function build() {
    dirty = false; title.textContent = TITLE; body.innerHTML = formHtml;
    addMeter(); $("smtAdd").onclick = () => { dirty = true; addMeter().querySelector("input").focus(); };
    const f = $("smtForm"); f.onsubmit = submit;
    f.addEventListener("input", (e) => { dirty = true; if (e.target.hasAttribute("aria-invalid")) mark(e.target, problem(e.target)); });
  }
  const mayClose = () => !sending && (!dirty || confirm("Close this form? The details you entered will be cleared."));
  dlg.querySelector(".smt-close").onclick = () => { if (mayClose()) finish(); };
  // Escape is handled here because browsers let a second Escape skip the "cancel" check. "cancel" still covers the Android back button.
  dlg.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); if (mayClose()) finish(); } });
  dlg.addEventListener("cancel", (e) => { if (e.target === dlg && !mayClose()) e.preventDefault(); });
  const clear = () => { body.innerHTML = ""; lastKey = requestId = ""; dirty = false; }; // entries don't outlive the popup
  function finish() { // also runs on the "close" event, for popups the browser closes itself
    if (dlg.open) dlg.close(); if (sending) return; clear();
    if (location.hash === "#smt") history.replaceState(null, "", location.pathname + location.search);
    if (opener) { opener.focus({ preventScroll: true }); opener = null; } // Safari doesn't focus a clicked link, so do it here
  }
  dlg.addEventListener("close", () => { if (!dlg.open && body.hasChildNodes()) finish(); });
  addEventListener("pagehide", () => { if (dlg.open && !sending) finish(); });
  const open = () => { if (dlg.open) return; if (!sending) build(); dlg.showModal(); dlg.scrollTop = 0; };
  openers.forEach((a) => {
    a.setAttribute("role", "button"); a.setAttribute("aria-haspopup", "dialog");
    a.addEventListener("click", (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); opener = a; open(); });
    a.addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); a.click(); } });
  });
  const fromHash = () => { if (location.hash === "#smt") open(); };
  addEventListener("hashchange", fromHash); fromHash();
})();
