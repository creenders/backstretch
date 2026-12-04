// The door's page logic. It holds no facts: every horse, move, feed and entry comes from the backend after sign-in.
(function () {
  const C = window.DOOR, $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const h = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } kids.flat(Infinity).forEach(c => c != null && e.append(c.nodeType ? c : document.createTextNode(String(c)))); return e; };
  const SKEY = "door.session.v1";
  let session = null, data = null;
  try { session = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
  // ---------- personal link: the token rides in the address after #t=, is kept on this device, and is wiped from the address bar ----------
  const LKEY = "door.link.v1";
  let link = null;
  try { link = localStorage.getItem(LKEY); } catch (e) {}
  const m = /^#t=([A-Za-z0-9_-]{20,})$/.exec(location.hash);
  if (m) { link = m[1]; try { localStorage.setItem(LKEY, link); } catch (e) {} history.replaceState(null, "", location.pathname + location.search); }

  // ---------- installable ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (isIOS && !standalone) $("#install").classList.remove("hidden");

  // ---------- auth: emailed one-time code, no password ----------
  async function auth(path, body) {
    const r = await fetch(C.url + "/auth/v1/" + path, { method: "POST", headers: { apikey: C.key, "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.msg || j.error_description || j.message || "That did not work."); return j;
  }
  $("#sendCode").onclick = async () => {
    const email = $("#email").value.trim().toLowerCase(); $("#signErr").textContent = "";
    if (!email) { $("#signErr").textContent = "Type your email first."; return; }
    try { await auth("otp", { email, create_user: false }); $("#codeBox").classList.remove("hidden"); $("#code").focus(); }
    catch (e) { $("#signErr").textContent = "If that address is on the door's list, a code is on its way. " + ""; $("#codeBox").classList.remove("hidden"); }
  };
  $("#haveCode").onclick = () => { $("#codeBox").classList.remove("hidden"); $("#code").focus(); };
  $("#verify").onclick = async () => {
    const email = $("#email").value.trim().toLowerCase(), token = $("#code").value.trim(); $("#signErr").textContent = "";
    try { const s = await auth("verify", { type: "email", email, token }); session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at }; localStorage.setItem(SKEY, JSON.stringify(session)); await load(); }
    catch (e) { $("#signErr").textContent = "That code did not open the door. Codes run out after a while; ask for a new one."; }
  };
  async function fresh() {
    if (session && session.expires_at && session.expires_at * 1000 < Date.now() + 60000 && session.refresh_token) {
      try { const s = await auth("token?grant_type=refresh_token", { refresh_token: session.refresh_token }); session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at }; localStorage.setItem(SKEY, JSON.stringify(session)); } catch (e) { session = null; }
    }
    return session;
  }
  async function door(op, body) {
    const headers = { apikey: C.key, "content-type": "application/json" };
    if (link) headers["x-door-link"] = link;
    else { await fresh(); if (!session) throw new Error("signed out"); headers.authorization = "Bearer " + session.access_token; }
    const r = await fetch(C.fn, { method: "POST", headers, body: JSON.stringify(Object.assign({ op }, body || {})) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 403) { const wasLink = !!link; signOut(); if (wasLink) $("#signErr").textContent = "This link no longer opens the door. Ask Collin for a fresh one."; throw new Error("not on the list"); }
    if (!r.ok) throw new Error(j.error || "failed"); return j;
  }
  function signOut() { session = null; link = null; try { localStorage.removeItem(SKEY); localStorage.removeItem(LKEY); } catch (e) {} $("#inside").classList.add("hidden"); $("#feedbar").classList.add("hidden"); $("#signin").classList.remove("hidden"); data = null; $("#hello").textContent = "The race, the gate and the beast. Sign in to see them."; ["#race", "#yourmove", "#gate", "#roundlog", "#eaten", "#lastNotice"].forEach(q => { const e = $(q); if (e) e.textContent = ""; }); }
  $("#signout").onclick = signOut;
  // the same sign-in as the link, for a Home Screen icon that does not share Safari's storage: paste the whole link or just the part after #t=
  $("#pasteOpen").onclick = async () => {
    const v = $("#pasteLink").value.trim(), mm = /(?:#t=)?([A-Za-z0-9_-]{20,})\s*$/.exec(v);
    $("#signErr").textContent = "";
    if (!mm) { $("#signErr").textContent = "That does not look like the door's link. Paste the whole link from your text."; return; }
    link = mm[1]; try { localStorage.setItem(LKEY, link); } catch (e) {}
    $("#pasteLink").value = ""; await load();
  };

  // ---------- render ----------
  const fmt = t => { try { return new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };
  function render() {
    $("#hello").textContent = "Signed in as " + data.me + ". Every figure and every move here is from a record; turn to the source on each horse.";
    $("#raceNote").textContent = data.horses.length + " horses. No odds, and no progress the records do not show.";
    const race = $("#race"); race.textContent = "";
    const backers = {}; data.backers.forEach(b => (backers[b.horse_id] = backers[b.horse_id] || []).push(b.who));
    const sel = $("#fHorse"); sel.textContent = ""; sel.append(h("option", { value: "", text: "No horse in particular" }));
    renderMoves();
    data.horses.forEach(x => {
      sel.append(h("option", { value: x.id, text: "Horse " + x.number + ": " + x.name }));
      const moves = data.moves.filter(m => m.horse_id === x.id);
      const mine = (backers[x.id] || []).includes(data.me);
      const card = x.card || {};
      const art = h("div", { class: "art" }); art.innerHTML = (window.DOOR_ART || {})[card.art] || "";
      const flipBtn = (label) => h("button", { type: "button", class: "flip", onclick: (ev) => turn(ev.target.closest(".horse")) }, label);
      const backSide = card.back ? h("div", { class: "side back" }, flipBtn("\u2190 Back to the card"), h("h3", { text: x.name }), card.back.lead ? h("p", { text: card.back.lead }) : null,
        h("h4", { text: "What we checked, and where it is from" }), h("ul", null, card.back.checked.map(c => h("li", null, c[0], h("br"), h("small", { text: c[1] })))),
        card.back.open && card.back.open.length ? h("p", { text: "Not found or not read yet: " + card.back.open.join(" ") }) : null) : null;
      const el = h("article", { class: "horse" + (moves.length ? " moved" : ""), "data-horse": x.id, "data-side": "front" }, h("div", { class: "side front" }, art,
        h("div", { class: "tag", text: card.tag || ("Horse " + x.number) }), h("h3", { text: x.name }),
        h("span", { class: "badge" + (moves.length ? " yes" : ""), text: moves.length ? "Moved, on record" : "Has not moved" }),
        h("dl", null, (card.stats || []).map(s => [h("dt", { text: s[0] }), h("dd", { text: s[1] + (s[2] ? " (" + s[2] + ")" : "") })])),
        moves.length ? h("div", { class: "fedlist" }, h("b", { text: "Real moves" }), moves.map(m => h("div", { text: (m.moved_at_text || fmt(m.moved_at)) + ": " + m.what + " Source: " + m.source }))) : null,
        h("p", { text: (backers[x.id] || []).length ? "Backed by " + backers[x.id].join(", ") : "No backers yet" }),
        h("div", { class: "row" },
          h("button", { type: "button", "aria-pressed": String(mine), "data-back": x.id, onclick: () => act("back", { horse: x.id, on: String(!mine) }, mine ? "You stepped off " + x.name + "." : "You are on " + x.name + ".") }, mine ? "You back this horse" : "Back this horse"),
          h("button", { type: "button", class: "soft", onclick: () => openFeed(x.id) }, "Feed it")),
        h("div", { class: "fedlist" }, data.feeds.filter(f => f.horse_id === x.id).slice(0, 3).map(f => h("div", { text: f.who + ": " + (f.kind === "A fact" ? "" : f.kind + ". ") + f.body + " (" + fmt(f.created_at) + ")" }))),
        card.back ? flipBtn("Turn it over: what we checked") : null), backSide);
      race.append(el);
    });
    const gate = $("#gate"); gate.textContent = "";
    if (!data.entries.length) gate.append(h("p", { class: "sub", text: "Nobody has entered a horse yet." }));
    data.entries.forEach(e => gate.append(h("div", { class: "e" }, h("b", { text: e.what }), h("div", { text: "Entered by " + e.who + ", " + e.status + "." }), e.why ? h("div", { text: "Why it could run: " + e.why }) : null, e.know ? h("div", { text: "What they know: " + e.know }) : null, e.help ? h("div", { text: "Who could help: " + e.help }) : null)));
    const names = Object.fromEntries(data.horses.map(x => [x.id, x.name]));
    $("#eaten").textContent = data.feeds.map(f => fmt(f.created_at) + "  " + f.who + " toward " + (names[f.horse_id] || "no horse named") + ": " + (f.kind === "A fact" ? "" : f.kind + ". ") + f.body).join("\n") || "Nothing yet.";
    // the round log: real moves, feeds and entries, newest first, each marked for what it is
    const log = [].concat(
      data.moves.map(m => ({ t: m.moved_at, when: m.moved_at_text || fmt(m.moved_at), k: "moved", s: (names[m.horse_id] || "") + ": " + m.what })),
      data.feeds.map(f => ({ t: f.created_at, when: fmt(f.created_at), k: "fed", s: f.who + " toward " + (names[f.horse_id] || "no horse named") + ": " + f.body })),
      data.entries.map(e => ({ t: e.created_at, when: fmt(e.created_at), k: "entered", s: e.who + " brought " + e.what + " (not yet sized)" }))
    ).sort((a, b) => (String(b.t || "") > String(a.t || "") ? 1 : -1)).slice(0, 40);
    const rl = $("#roundlog"); rl.textContent = "";
    log.forEach(l => rl.append(h("li", { class: "k-" + l.k }, h("span", { class: "kind", text: l.k }), h("span", { class: "when", text: l.when }), h("span", { text: l.s }))));
    if (!log.length) rl.append(h("li", { text: "Nothing yet." }));
    $$("#modes button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === data.mode)));
    const iosOutside = isIOS && !standalone;
    $("#iosNotices").classList.toggle("hidden", !iosOutside); $("#modes").classList.toggle("hidden", iosOutside); $("#pushState").classList.toggle("hidden", iosOutside);
    pushState();
  }
  function turn(el) {
    if (!el) return; const to = el.dataset.side === "back" ? "front" : "back";
    const land = () => { el.dataset.side = to; const b = el.querySelector("." + to + " .flip"); if (b) b.focus({ preventScroll: true }); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { land(); return; }
    el.classList.add("turning"); setTimeout(() => { el.classList.remove("turning"); land(); el.classList.add("landing"); setTimeout(() => el.classList.remove("landing"), 200); }, 160);
  }
  // ---------- your move: the matters the city says are this person's to decide; each person sees only his own ----------
  function renderMoves() {
    const box = $("#yourmove"), list = data.matters || []; box.textContent = "";
    $("#ymNote").textContent = list.length ? list.length + (list.length === 1 ? " matter is" : " matters are") + " yours to move. Nearest date first." : "Nothing is waiting on you.";
    const sorted = list.slice().sort((a, b) => String((a.binding_date || {}).date || "9999") < String((b.binding_date || {}).date || "9999") ? -1 : 1);
    sorted.forEach(mt => {
      const it = mt.item || {}, pk = it.pick_up || {}, bd = it.binding_date || mt.binding_date || null;
      const said = (data.answers || []).filter(a => a.matter_id === mt.id);
      let pick = null; const words = h("textarea", { rows: "2", maxlength: "1200", "aria-label": "In your own words" });
      const choices = h("div", { class: "row" }, (pk.choices || []).map(c => h("button", { type: "button", class: "soft letter", "aria-pressed": "false", onclick: (ev) => { pick = pick === c.letter ? null : c.letter; ev.target.closest(".row").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.l === pick))); }, "data-l": c.letter }, c.letter + ". " + c.text)));
      const err = h("p", { class: "err" });
      box.append(h("article", { class: "matter" + (said.length ? " answered" : "") },
        h("div", { class: "tag", text: bd && bd.date ? "By " + new Date(bd.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) + (bd.inferred ? " (inferred)" : "") + ": " + bd.what : "No binding date on record" }),
        h("h3", { text: it.title || mt.title }),
        h("p", { text: it.where_it_stands || "" }),
        pk.ask ? h("p", { class: "ask", text: pk.ask }) : null,
        choices,
        pk.own_words !== false ? h("label", { text: "Or in your own words" }) : null, pk.own_words !== false ? words : null,
        h("div", { class: "row" }, h("button", { type: "button", onclick: async () => { err.textContent = ""; try { await door("answer", { matter: mt.id, choice: pick, text: words.value }); await load(); flash("Your answer is with the Desk."); } catch (e) { err.textContent = e.message; } } }, "Send my answer")), err,
        (it.with_collin || []).length ? h("div", { class: "withc" }, h("b", { text: "With Collin, for your awareness" }), h("ul", null, it.with_collin.map(w => h("li", { text: typeof w === "string" ? w : (w.what || w.text || JSON.stringify(w)) })))) : null,
        said.length ? h("div", { class: "fedlist" }, h("b", { text: "You said" }), said.map(a => h("div", { text: fmt(a.created_at) + ": " + (a.choice ? a.choice + ". " : "") + (a.body === "(letter only)" ? "" : a.body) }))) : null));
    });
  }
  async function load() {
    try { data = await door("cards"); } catch (e) { return; }
    $("#signin").classList.add("hidden"); $("#inside").classList.remove("hidden"); $("#feedbar").classList.remove("hidden"); render();
  }
  async function act(op, body, okMsg) { try { await door(op, body); await load(); flash(okMsg); } catch (e) { flash("That did not land: " + e.message); } }
  function flash(m) { $("#pushState").textContent = m; }

  // ---------- feed, enter ----------
  function openFeed(horse) { $("#fHorse").value = horse || ""; $("#fText").value = ""; $("#fErr").textContent = ""; $("#feedDlg").showModal(); }
  $("#feedBtn").onclick = () => openFeed("");
  $("#fSend").onclick = async () => {
    const text = $("#fText").value.trim(), kind = $("#fKind").value;
    if (!text && kind !== "Call me") { $("#fErr").textContent = "One line is plenty, but it needs one."; return; }
    try { await door("feed", { horse: $("#fHorse").value, kind, text }); $("#feedDlg").close(); await load(); flash("Fed. The Desk reads it next."); } catch (e) { $("#fErr").textContent = e.message; }
  };
  $("#enterBtn").onclick = () => { ["#eWhat", "#eWhy", "#eKnow", "#eHelp"].forEach(s => $(s).value = ""); $("#eErr").textContent = ""; $("#enterDlg").showModal(); };
  $("#eSend").onclick = async () => {
    const what = $("#eWhat").value.trim(); if (!what) { $("#eErr").textContent = "Say what the horse is."; return; }
    try { await door("enter", { what, why: $("#eWhy").value, know: $("#eKnow").value, help: $("#eHelp").value }); $("#enterDlg").close(); await load(); flash("At the gate, not yet sized."); } catch (e) { $("#eErr").textContent = e.message; }
  };

  // ---------- notices ----------
  function b64u(s) { const p = "=".repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); }
  async function pushState() {
    const el = $("#pushState");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) { el.textContent = isIOS && !standalone ? "Notices need the door on your Home Screen first (two steps above)." : "This browser cannot take notices."; return; }
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    el.textContent = data.mode === "off" ? "Notices are off." : sub ? "Notices are on for this device." : "Pick a setting to switch notices on for this device.";
  }
  $$("#modes button").forEach(b => b.onclick = async () => {
    const mode = b.dataset.mode;
    try {
      if (mode !== "off") {
        if (!("PushManager" in window)) { flash(isIOS ? "Put the door on your Home Screen first, then switch notices on there." : "This browser cannot take notices."); return; }
        const perm = await Notification.requestPermission(); if (perm !== "granted") { flash("Notices are blocked for this page in the phone's settings."); return; }
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(data.vapid) }));
        await door("subscribe", sub.toJSON());
      }
      await door("prefs", { mode }); data.mode = mode; render();
    } catch (e) { flash("Could not switch notices: " + e.message); }
  });
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.type === "notice") { $("#lastNotice").textContent = "Last notice on this device, " + fmt(e.data.at) + ":\n" + e.data.title + "\n" + e.data.body; load(); } });

  if (link || session) load();
})();
