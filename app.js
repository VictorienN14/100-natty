"use strict";
/* 100 % Natty : suivi des repas, calories, macros et vitamines.
   Une seule page, sans serveur. Données dans un dépôt GitHub privé (ou sur l'appareil en mode local). */

const DATA_FILE = "natty-donnees.json";
const LS = { data: "natty-data", cfg: "natty-gh", ai: "natty-ai", dirty: "natty-dirty", sha: "natty-sha", mode: "natty-mode" };
const DEFAULT_MODEL = "claude-haiku-5-5";

/* ------------------------------------------------------------------ nutriments */
// ajr : apports de référence de l'étiquetage européen (règlement UE 1169/2011, annexe XIII), modifiables nulle part : simple repère
const NUTS = [
  { k: "kcal", l: "Calories", u: "kcal", d: 0 },
  { k: "prot", l: "Protéines", u: "g", d: 1 },
  { k: "glu", l: "Glucides", u: "g", d: 1 },
  { k: "suc", l: "dont sucres", u: "g", d: 1, sub: true },
  { k: "lip", l: "Lipides", u: "g", d: 1 },
  { k: "ags", l: "dont acides gras saturés", u: "g", d: 1, sub: true },
  { k: "fib", l: "Fibres", u: "g", d: 1 },
  { k: "sel", l: "Sel", u: "g", d: 2 },
];
const MICROS = [
  { k: "ca", l: "Calcium", u: "mg", ajr: 800, d: 0 },
  { k: "fe", l: "Fer", u: "mg", ajr: 14, d: 1 },
  { k: "mg", l: "Magnésium", u: "mg", ajr: 375, d: 0 },
  { k: "k", l: "Potassium", u: "mg", ajr: 2000, d: 0 },
  { k: "zn", l: "Zinc", u: "mg", ajr: 10, d: 1 },
  { k: "vA", l: "Vitamine A", u: "µg", ajr: 800, d: 0 },
  { k: "vD", l: "Vitamine D", u: "µg", ajr: 5, d: 1 },
  { k: "vE", l: "Vitamine E", u: "mg", ajr: 12, d: 1 },
  { k: "vC", l: "Vitamine C", u: "mg", ajr: 80, d: 0 },
  { k: "b1", l: "Vitamine B1", u: "mg", ajr: 1.1, d: 2 },
  { k: "b2", l: "Vitamine B2", u: "mg", ajr: 1.4, d: 2 },
  { k: "b3", l: "Vitamine B3", u: "mg", ajr: 16, d: 1 },
  { k: "b6", l: "Vitamine B6", u: "mg", ajr: 1.4, d: 2 },
  { k: "b9", l: "Vitamine B9", u: "µg", ajr: 200, d: 0 },
  { k: "b12", l: "Vitamine B12", u: "µg", ajr: 2.5, d: 1 },
];
const ALLK = [...NUTS, ...MICROS].map((n) => n.k);
const MEALS = [
  { k: "matin", l: "Petit-déjeuner" },
  { k: "midi", l: "Déjeuner" },
  { k: "soir", l: "Dîner" },
  { k: "snack", l: "Collations" },
];
const TARGETS = [
  { k: "kcal", l: "Calories", u: "kcal" },
  { k: "prot", l: "Protéines", u: "g" },
  { k: "glu", l: "Glucides", u: "g" },
  { k: "lip", l: "Lipides", u: "g" },
  { k: "fib", l: "Fibres", u: "g" },
];

/* ------------------------------------------------------------------ outils */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const now = () => Date.now();
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[^a-z0-9]+/g, " ").trim();
function fmt(v, d = 0) {
  if (v == null || !isFinite(v)) return "–";
  return Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: d });
}
const num = (s) => { if (s == null) return null; const t = String(s).trim().replace(",", "."); if (t === "") return null; const v = parseFloat(t); return isFinite(v) ? v : null; };
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayKey(new Date());
const parseDay = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };
function dayLabel(k) {
  if (k === today()) return "Aujourd'hui";
  if (k === addDays(today(), -1)) return "Hier";
  if (k === addDays(today(), 1)) return "Demain";
  const s = parseDay(k).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function toast(msg, ms = 3200) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(t._t);
  t._t = setTimeout(() => (t.hidden = true), ms);
}
const ICONS = {
  day: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  plate: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
  apple: '<path d="M12 7c-1-2-3-3-5-2-3 1-3 6-1 10 1 2 3 4 4 4s1-.5 2-.5 1 .5 2 .5 3-2 4-4c2-4 2-9-1-10-2-1-4 0-5 2z"/><path d="M12 7c0-2 1-4 3-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  scan: '<path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M7 8v8M10 8v8M13 8v8M16 8v8"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  cloud: '<path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9H7z"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
};
const ic = (n, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

/* ------------------------------------------------------------------ Ciqual */
const CQ = { list: [], byCode: new Map(), groups: [], ready: false };
async function loadCiqual() {
  try {
    const r = await fetch("ciqual.json");
    const j = await r.json();
    CQ.groups = j.groups;
    for (const [code, name, g, vals] of j.foods) {
      const per100 = {};
      j.keys.forEach((k, i) => { if (vals[i] != null) per100[k] = vals[i]; });
      const it = { code, name, group: j.groups[g], per100, s: norm(name) };
      CQ.list.push(it); CQ.byCode.set(code, it);
    }
    CQ.ready = true;
  } catch (e) { console.error(e); toast("Base Ciqual indisponible : recharge l'appli avec une connexion."); }
}

/* ------------------------------------------------------------------ données */
function emptyData() {
  return {
    app: "100-natty", version: 1, updatedAt: now(),
    prefs: { u: 0, targets: { kcal: 2000, prot: 90, glu: 230, lip: 70, fib: 30 } },
    foods: {}, recipes: {}, entries: {},
  };
}
function migrate(d) {
  if (!d.prefs) d.prefs = emptyData().prefs;
  if (!d.prefs.targets) d.prefs.targets = emptyData().prefs.targets;
  d.foods = d.foods || {}; d.recipes = d.recipes || {}; d.entries = d.entries || {};
  d.version = 1; d.app = "100-natty";
  return d;
}
// Fusion de deux versions (deux appareils) : élément par élément, la modification la plus récente gagne.
// Une suppression est une modification (del: true), elle se propage donc aussi.
function merge(a, b) {
  const out = migrate(JSON.parse(JSON.stringify(b)));
  a = migrate(a);
  for (const col of ["foods", "recipes", "entries"]) {
    for (const [id, it] of Object.entries(a[col])) {
      const o = out[col][id];
      if (!o || (it.u || 0) > (o.u || 0)) out[col][id] = it;
    }
  }
  if ((a.prefs.u || 0) > (out.prefs.u || 0)) out.prefs = a.prefs;
  // les suppressions de plus de 120 jours peuvent être oubliées
  const old = now() - 120 * 864e5;
  for (const col of ["foods", "recipes", "entries"]) for (const [id, it] of Object.entries(out[col])) if (it.del && (it.u || 0) < old && col === "entries") delete out[col][id];
  out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  return out;
}

let data = null;
const ui = { tab: "day", day: today(), showMicros: false, bilan: 7, foodQ: "" };

/* ------------------------------------------------------------------ éléments : aliments Ciqual, fiches perso, plats */
// ref : "c:<code Ciqual>", "f:<id fiche>", "r:<id plat>"
function item(ref) {
  if (!ref) return null;
  const [t, id] = [ref.slice(0, 1), ref.slice(2)];
  if (t === "c") { const c = CQ.byCode.get(+id); return c ? { ref, kind: "ciqual", name: c.name, sub: c.group, per100: c.per100, units: [], code: c.code } : null; }
  if (t === "f") { const f = data.foods[id]; return f ? { ref, kind: "food", name: f.name, sub: [f.brand, f.src === "off" ? "Open Food Facts" : "Ma fiche"].filter(Boolean).join(" · "), per100: f.per100 || {}, units: f.units || [], food: f, del: f.del } : null; }
  if (t === "r") { const r = data.recipes[id]; if (!r) return null; const rt = recipeTotals(r); return { ref, kind: "recipe", name: r.name, sub: "Plat · " + fmt(rt.portion.kcal) + " kcal la portion", recipe: r, rt, del: r.del }; }
  return null;
}
function recipeTotals(r) {
  const tot = {}; let raw = 0;
  for (const ing of r.items || []) {
    const it = item(ing.ref); const g = +ing.g || 0; raw += g;
    if (!it || it.kind === "recipe") continue;
    for (const k of ALLK) if (it.per100[k] != null) tot[k] = (tot[k] || 0) + it.per100[k] * g / 100;
  }
  const portions = Math.max(1, +r.portions || 1);
  const weight = +r.cooked || raw || 0;
  const portion = {}, per100 = {};
  for (const k of Object.keys(tot)) { portion[k] = tot[k] / portions; if (weight) per100[k] = tot[k] / weight * 100; }
  return { tot, raw, weight, portions, portion, per100, portionG: weight ? weight / portions : null };
}
// nutriments pour une quantité : unit "g", "p" (portion de plat), "u" (unité de fiche, ug grammes l'unité)
function nutOf(it, qty, unit, ug) {
  const out = {}; if (!it) return out;
  qty = +qty || 0;
  if (it.kind === "recipe") {
    const rt = it.rt;
    if (unit === "p") for (const k in rt.portion) out[k] = rt.portion[k] * qty;
    else for (const k in rt.per100) out[k] = rt.per100[k] * qty / 100;
    return out;
  }
  const g = unit === "u" ? qty * (+ug || 0) : qty;
  for (const k in it.per100) out[k] = it.per100[k] * g / 100;
  return out;
}
function add(a, b) { for (const k in b) a[k] = (a[k] || 0) + b[k]; return a; }
function entriesOf(day) { return Object.values(data.entries).filter((e) => e.day === day && !e.del).sort((a, b) => (a.c || 0) - (b.c || 0)); }
function entryNut(e) { return nutOf(item(e.ref), e.qty, e.unit, e.ug); }
function dayTotals(day) { const t = {}; for (const e of entriesOf(day)) add(t, entryNut(e)); return t; }
function qtyLabel(e) {
  if (e.unit === "p") return fmt(e.qty, 2) + (e.qty > 1 ? " portions" : " portion");
  if (e.unit === "u") return fmt(e.qty, 2) + " × " + (e.un || "unité") + " · " + fmt(e.qty * e.ug) + " g";
  return fmt(e.qty) + " g";
}

/* ------------------------------------------------------------------ recherche */
function search(q, { recipes = true, limit = 60 } = {}) {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return [];
  const res = [];
  const score = (s, name) => {
    if (!words.every((w) => s.includes(w))) return -1;
    let sc = 0;
    if (s.startsWith(words[0])) sc += 30;
    if (s.split(" ")[0] === words[0]) sc += 20;
    sc -= name.length / 10;
    if (/\bcru\b|\bcrue\b|\bnature\b/.test(s)) sc += 3;
    if (norm(name.split(",")[0]) === words[0] && name.includes(",")) sc += 15; // « Banane, chair… » avant « Banane plantain »
    if (/prelevee|preemballe/.test(s) && !words.some((w) => w.startsWith("pre"))) sc -= 25;
    if (s.split(" ").every((w) => words.includes(w))) sc += 30; // le nom est exactement la recherche (« Oeuf cru »)
    if (used.has(s)) sc += 40; // déjà utilisé : en premier
    return sc;
  };
  const used = new Set();
  for (const e of Object.values(data.entries)) if (!e.del && e.ref.startsWith("c:")) { const c = CQ.byCode.get(+e.ref.slice(2)); if (c) used.add(c.s); }
  const hidden = new Set();
  for (const f of Object.values(data.foods)) {
    if (f.del) continue;
    if (f.base) hidden.add(f.base);
    const s = norm(f.name + " " + (f.brand || ""));
    const sc = score(s, f.name);
    if (sc >= 0) res.push({ ref: "f:" + f.id, sc: sc + 100 });
  }
  if (recipes) for (const r of Object.values(data.recipes)) {
    if (r.del) continue;
    const sc = score(norm(r.name), r.name);
    if (sc >= 0) res.push({ ref: "r:" + r.id, sc: sc + 120 });
  }
  for (const c of CQ.list) {
    if (hidden.has("c:" + c.code)) continue;
    const sc = score(c.s, c.name);
    if (sc >= 0) res.push({ ref: "c:" + c.code, sc });
  }
  res.sort((a, b) => b.sc - a.sc);
  return res.slice(0, limit).map((r) => item(r.ref)).filter(Boolean);
}
function recents(n = 25) {
  const seen = new Set(), out = [];
  const list = Object.values(data.entries).filter((e) => !e.del).sort((a, b) => (b.c || 0) - (a.c || 0));
  for (const e of list) {
    if (seen.has(e.ref)) continue; seen.add(e.ref);
    const it = item(e.ref); if (!it || it.del) continue;
    out.push({ it, last: e }); if (out.length >= n) break;
  }
  return out;
}

/* ------------------------------------------------------------------ enregistrement */
const store = { mode: null, sha: null, dirty: false, saving: false, timer: null, status: "" };
function ghCfg() { try { return JSON.parse(localStorage.getItem(LS.cfg) || "null"); } catch { return null; } }
function aiCfg() { try { return JSON.parse(localStorage.getItem(LS.ai) || "null") || {}; } catch { return {}; } }
function saveLocal() {
  try {
    localStorage.setItem(LS.data, JSON.stringify(data));
    localStorage.setItem(LS.dirty, store.dirty ? "1" : "");
    localStorage.setItem(LS.sha, store.sha || "");
  } catch (e) { toast("Mémoire de l'appareil pleine : la sauvegarde locale a échoué."); }
}
function touch(obj) { obj.u = now(); data.updatedAt = now(); }
function changed() {
  store.dirty = store.mode === "gh";
  saveLocal(); render();
  if (store.mode === "gh") { clearTimeout(store.timer); store.timer = setTimeout(sync, 1200); setStatus("busy"); }
}
function setStatus(s) {
  store.status = s; const b = $("#sync"); if (!b) return;
  b.className = "sync " + s;
  b.title = { ok: "Synchronisé avec GitHub", busy: "Synchronisation…", warn: "Pas encore synchronisé (hors ligne ?)", local: "Données sur cet appareil seulement" }[s] || "";
}

const GH = {
  url(c, path) { return `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/contents/${path || DATA_FILE}`; },
  async req(method, url, body, headers, c) {
    c = c || ghCfg();
    return fetch(url, { method, cache: "no-store", headers: { Authorization: "Bearer " + c.token, "X-GitHub-Api-Version": "2022-11-28", Accept: "application/vnd.github+json", ...(body ? { "Content-Type": "application/json" } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  },
  enc(str) { const b = new TextEncoder().encode(str); let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(bin); },
  dec(b64) { const bin = atob(b64.replace(/\s/g, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); },
  async test(c) {
    try {
      const r = await GH.req("GET", `https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`, null, null, c);
      if (r.status === 401) return "Jeton refusé : vérifie-le, il a peut-être expiré.";
      if (r.status === 404) return "Dépôt introuvable avec ce jeton : vérifie le pseudo, le nom du dépôt, et que le jeton y a accès.";
      if (!r.ok) return "GitHub a répondu " + r.status + ".";
      const j = await r.json();
      if (!j.private) return "Ce dépôt est public : tout le monde pourrait lire les données. Passe-le en privé sur GitHub, puis réessaie.";
      if (j.permissions && !j.permissions.push) return "Ce jeton ne peut pas écrire dans le dépôt : donne-lui « Contents : Read and write ».";
      return null;
    } catch { return "GitHub est injoignable : vérifie la connexion internet."; }
  },
  async read(c) {
    c = c || ghCfg();
    const r = await GH.req("GET", GH.url(c), null, null, c);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("GitHub a répondu " + r.status);
    const meta = await r.json();
    let text;
    if (meta.content && meta.encoding === "base64") text = GH.dec(meta.content);
    else { const rr = await GH.req("GET", GH.url(c), null, { Accept: "application/vnd.github.raw+json" }, c); text = await rr.text(); }
    return { json: migrate(JSON.parse(text)), sha: meta.sha };
  },
  async write(json, sha, c) {
    c = c || ghCfg();
    const body = { message: "100 % Natty : " + new Date().toLocaleString("fr-FR"), content: GH.enc(JSON.stringify(json)) };
    if (sha) body.sha = sha;
    return GH.req("PUT", GH.url(c), body, null, c);
  },
  async putFile(path, b64, c) {
    c = c || ghCfg();
    const r = await GH.req("PUT", GH.url(c, path), { message: "100 % Natty : photo", content: b64 }, null, c);
    if (!r.ok) throw new Error("GitHub a répondu " + r.status);
  },
  async getFileBlob(path, c) {
    c = c || ghCfg();
    const r = await GH.req("GET", GH.url(c, path), null, { Accept: "application/vnd.github.raw+json" }, c);
    if (!r.ok) throw new Error("GitHub a répondu " + r.status);
    return r.blob();
  },
};

// Synchronisation : on lit GitHub, on fusionne avec ce qui est ici, on renvoie si besoin.
async function sync({ quiet = true } = {}) {
  if (store.mode !== "gh" || store.saving) return;
  store.saving = true; clearTimeout(store.timer); setStatus("busy");
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await GH.read();
      const merged = remote ? merge(data, remote.json) : data;
      const needPush = !remote || store.dirty || JSON.stringify(merged) !== JSON.stringify(remote.json);
      const before = JSON.stringify(data);
      data = merged;
      if (!needPush) { store.sha = remote.sha; store.dirty = false; break; }
      const r = await GH.write(data, remote && remote.sha);
      if (r.status === 409 || r.status === 422) continue; // écrit entre-temps par un autre appareil : on refusionne
      if (r.status === 401) throw new Error("jeton refusé ou expiré (Réglages)");
      if (!r.ok) throw new Error("GitHub a répondu " + r.status);
      const j = await r.json(); store.sha = j.content.sha; store.dirty = false;
      if (before !== JSON.stringify(data)) render();
      break;
    }
    saveLocal(); setStatus(store.dirty ? "warn" : "ok");
    if (!quiet) toast("Synchronisé.");
    render();
  } catch (e) {
    setStatus("warn");
    if (!quiet || !/fetch|network|load/i.test(e.message)) toast("Synchronisation impossible : " + (/fetch|network|load/i.test(e.message) ? "pas de connexion" : e.message) + ". Nouvel essai plus tard.");
  }
  store.saving = false;
}
window.addEventListener("online", () => sync());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { sync(); if (ui.day !== today() && ui.wasToday) { ui.day = today(); render(); } } });

/* ------------------------------------------------------------------ Open Food Facts */
const OFF_MAP = [
  ["prot", "proteins_100g", 1], ["glu", "carbohydrates_100g", 1], ["suc", "sugars_100g", 1], ["lip", "fat_100g", 1],
  ["ags", "saturated-fat_100g", 1], ["fib", "fiber_100g", 1], ["sel", "salt_100g", 1],
  ["ca", "calcium_100g", 1e3], ["fe", "iron_100g", 1e3], ["mg", "magnesium_100g", 1e3], ["k", "potassium_100g", 1e3], ["zn", "zinc_100g", 1e3],
  ["vA", "vitamin-a_100g", 1e6], ["vD", "vitamin-d_100g", 1e6], ["vE", "vitamin-e_100g", 1e3], ["vC", "vitamin-c_100g", 1e3],
  ["b1", "vitamin-b1_100g", 1e3], ["b2", "vitamin-b2_100g", 1e3], ["b3", "vitamin-pp_100g", 1e3], ["b6", "vitamin-b6_100g", 1e3],
  ["b9", "vitamin-b9_100g", 1e6], ["b12", "vitamin-b12_100g", 1e6],
];
async function offLookup(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,product_name_fr,brands,nutriments,serving_quantity`, { cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("Open Food Facts a répondu " + r.status);
  const j = await r.json();
  if (!j.product || j.status === 0) return null;
  const p = j.product, n = p.nutriments || {};
  const per100 = {};
  let kcal = n["energy-kcal_100g"];
  if (kcal == null && n["energy_100g"] != null) kcal = n["energy_100g"] / 4.184;
  if (kcal != null) per100.kcal = Math.round(+kcal);
  for (const [k, f, m] of OFF_MAP) if (n[f] != null && isFinite(+n[f])) per100[k] = Math.round(+n[f] * m * 1000) / 1000;
  const units = [];
  if (+p.serving_quantity > 0) units.push({ n: "portion", g: +p.serving_quantity });
  return { name: (p.product_name_fr || p.product_name || "").trim(), brand: (p.brands || "").split(",")[0].trim(), barcode: code, per100, units, complete: per100.kcal != null && per100.prot != null && per100.glu != null && per100.lip != null };
}
function foodByBarcode(code) {
  const list = Object.values(data.foods).filter((f) => f.barcode === code && !f.del);
  return list.find((f) => f.src !== "off") || list[0] || null;
}

/* ------------------------------------------------------------------ lecture d'étiquette par Claude */
const LABEL_PROMPT = `Tu lis la photo d'une étiquette de produit alimentaire (tableau de valeurs nutritionnelles, emballage).
Réponds UNIQUEMENT avec un objet JSON, sans texte autour, de cette forme :
{"name": "nom du produit ou null", "brand": "marque ou null", "per100": {"kcal": n, "prot": n, "glu": n, "suc": n, "lip": n, "ags": n, "fib": n, "sel": n, "ca": n, "fe": n, "mg": n, "k": n, "zn": n, "vA": n, "vD": n, "vE": n, "vC": n, "b1": n, "b2": n, "b3": n, "b6": n, "b9": n, "b12": n}, "portion_g": n ou null}
Règles :
- Valeurs pour 100 g (ou 100 ml) telles qu'imprimées. Si seule une colonne par portion existe, convertis pour 100 g avec le poids de la portion.
- kcal = énergie en kilocalories (si seuls les kJ sont donnés, divise par 4,184).
- prot, glu (glucides), suc (dont sucres), lip (matières grasses), ags (dont acides gras saturés), fib (fibres), sel : en grammes.
- ca, fe, mg (magnésium), k (potassium), zn : en mg. vA, vD, b9, b12 : en µg. vE, vC, b1, b2, b3, b6 : en mg.
- Mets null pour toute valeur absente de l'étiquette. N'invente rien.
- portion_g : poids d'une portion ou d'une unité si l'étiquette l'indique (ex. "1 pot = 125 g"), sinon null.`;
async function claudeCall(content, maxTokens) {
  const a = aiCfg();
  if (!a.key) throw new Error("NO_KEY");
  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": a.key, "anthropic-version": "2023-06-01", "content-type": "application/json", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model: a.model || DEFAULT_MODEL, max_tokens: maxTokens, messages: [{ role: "user", content }] }),
    });
  } catch { throw new Error("pas de connexion"); }
  if (!r.ok) {
    let m = ""; try { m = (await r.json()).error.message; } catch {}
    if (r.status === 401) throw new Error("clé API refusée");
    if (r.status === 400 && /credit|balance/i.test(m)) throw new Error("crédits API épuisés");
    if (r.status === 404) throw new Error("modèle inconnu (" + (a.model || DEFAULT_MODEL) + ")");
    throw new Error("erreur " + r.status + (m ? " : " + m : ""));
  }
  const j = await r.json();
  return (j.content || []).map((c) => c.text || "").join("");
}
async function readLabel(jpegB64) {
  const txt = await claudeCall([{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegB64 } }, { type: "text", text: LABEL_PROMPT }], 800);
  const m = txt.match(/\{[\s\S]*\}/); if (!m) throw new Error("réponse illisible");
  const j = JSON.parse(m[0]);
  const per100 = {};
  for (const k of ALLK) { const v = j.per100 && j.per100[k]; if (v != null && isFinite(+v)) per100[k] = +v; }
  return { name: j.name || "", brand: j.brand || "", per100, portion_g: +j.portion_g > 0 ? +j.portion_g : null };
}

/* ------------------------------------------------------------------ photos */
function fileToJpeg(file, max, quality) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("image illisible")); };
    img.src = url;
  });
}
function pickPhoto() {
  return new Promise((res) => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.capture = "environment";
    inp.onchange = () => res(inp.files[0] || null);
    inp.click();
  });
}

/* ------------------------------------------------------------------ feuilles (fenêtres du bas) */
const sheets = [];
function sheet(title, html, { onClose, wide } = {}) {
  const el = document.createElement("div");
  el.className = "sheet-wrap";
  el.innerHTML = `<div class="sheet ${wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="sheet-hd"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Fermer">${ic("x")}</button></header>
    <div class="sheet-bd">${html}</div></div>`;
  document.body.appendChild(el);
  document.body.classList.add("noscroll");
  const close = () => { el.remove(); sheets.splice(sheets.indexOf(api), 1); if (!sheets.length) document.body.classList.remove("noscroll"); onClose && onClose(); };
  el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-close]")) close(); });
  const api = { el, close, $: (s) => $(s, el), $$: (s) => $$(s, el) };
  sheets.push(api);
  requestAnimationFrame(() => el.classList.add("on"));
  return api;
}
function confirmBox(msg, okLabel, fn) {
  const s = sheet("Confirmer", `<p>${msg}</p><div class="row end"><button class="btn" data-close>Annuler</button><button class="btn danger" id="ok">${esc(okLabel)}</button></div>`);
  s.$("#ok").onclick = () => { s.close(); fn(); };
}

/* ------------------------------------------------------------------ rendu principal */
function render() {
  if (!data) return renderWelcome();
  $("#tabs").hidden = false;
  $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === ui.tab));
  const v = { day: viewDay, plats: viewPlats, foods: viewFoods, bilan: viewBilan, prefs: viewPrefs }[ui.tab];
  const y = window.scrollY;
  $("#main").innerHTML = v();
  bind[ui.tab] && bind[ui.tab]();
  if (ui.keepScroll) window.scrollTo(0, y);
  ui.keepScroll = true;
  setStatus(store.mode === "local" ? "local" : store.status || "ok");
}
function goTab(t) { ui.tab = t; ui.keepScroll = false; render(); window.scrollTo(0, 0); }

function ring(val, target, size = 148, stroke = 13) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = target ? Math.min(val / target, 1) : 0;
  const over = target && val > target * 1.05;
  return `<svg class="ring ${over ? "over" : ""}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-width="${stroke}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}
function bar(k, label, val, target, unit) {
  const p = target ? Math.min(val / target, 1) * 100 : 0;
  const over = target && val > target * 1.1;
  return `<div class="macro m-${k}">
    <div class="macro-top"><span>${label}</span><span class="num"><b>${fmt(val)}</b> / ${fmt(target)} ${unit}</span></div>
    <div class="track ${over ? "over" : ""}"><i style="width:${p}%"></i></div></div>`;
}

function viewDay() {
  const t = data.prefs.targets, tot = dayTotals(ui.day), es = entriesOf(ui.day);
  ui.wasToday = ui.day === today();
  const left = (t.kcal || 0) - (tot.kcal || 0);
  const micros = MICROS.map((m) => {
    const v = tot[m.k] || 0, p = Math.min(v / m.ajr, 1) * 100;
    return `<div class="micro"><div class="macro-top"><span>${m.l}</span><span class="num">${fmt(v, m.d)} ${m.u} · ${fmt(v / m.ajr * 100)} %</span></div><div class="track thin"><i style="width:${p}%"></i></div></div>`;
  }).join("");
  const meals = MEALS.map((m) => {
    const list = es.filter((e) => e.meal === m.k);
    const kc = list.reduce((s, e) => s + (entryNut(e).kcal || 0), 0);
    return `<section class="card meal">
      <header class="meal-hd"><h3>${m.l}</h3><span class="num soft">${list.length ? fmt(kc) + " kcal" : ""}</span></header>
      ${list.map((e) => { const it = item(e.ref), n = entryNut(e); return `<button class="entry" data-entry="${e.id}">
        <span class="entry-name">${esc(it ? it.name : e.name || "Élément supprimé")}<small>${esc(qtyLabel(e))}</small></span>
        <span class="entry-kcal num">${fmt(n.kcal)}<small>kcal</small></span></button>`; }).join("")}
      <button class="add-line" data-add="${m.k}">${ic("plus")} Ajouter</button>
    </section>`;
  }).join("");
  return `
  <div class="daynav">
    <button class="icon-btn" id="prevDay" aria-label="Jour précédent">${ic("left")}</button>
    <button class="daynav-label" id="pickDay">${esc(dayLabel(ui.day))}<input type="date" id="dayInput" value="${ui.day}" aria-label="Choisir une date"></button>
    <button class="icon-btn" id="nextDay" aria-label="Jour suivant">${ic("right")}</button>
  </div>
  <section class="card summary">
    <div class="ring-box">${ring(tot.kcal || 0, t.kcal)}
      <div class="ring-txt"><b class="num">${fmt(tot.kcal || 0)}</b><span>sur ${fmt(t.kcal)} kcal</span>
      <em class="num ${left < 0 ? "neg" : ""}">${left >= 0 ? "reste " + fmt(left) : "+" + fmt(-left) + " kcal"}</em></div>
    </div>
    <div class="macros">
      ${bar("prot", "Protéines", tot.prot || 0, t.prot, "g")}
      ${bar("glu", "Glucides", tot.glu || 0, t.glu, "g")}
      ${bar("lip", "Lipides", tot.lip || 0, t.lip, "g")}
      ${bar("fib", "Fibres", tot.fib || 0, t.fib, "g")}
    </div>
    <button class="more" id="toggleMicros" aria-expanded="${ui.showMicros}">${ui.showMicros ? "Masquer" : "Voir"} vitamines et minéraux</button>
    ${ui.showMicros ? `<div class="micros">${micros}<p class="note">En % des apports de référence de l'étiquetage européen. Les valeurs manquantes sur une fiche comptent pour zéro.</p></div>` : ""}
  </section>
  ${meals}
  <button class="fab" id="fab" aria-label="Ajouter un aliment">${ic("plus")}</button>`;
}
const bind = {};
bind.day = () => {
  $("#prevDay").onclick = () => { ui.day = addDays(ui.day, -1); render(); };
  $("#nextDay").onclick = () => { ui.day = addDays(ui.day, 1); render(); };
  $("#dayInput").onchange = (e) => { if (e.target.value) { ui.day = e.target.value; render(); } };
  $("#toggleMicros").onclick = () => { ui.showMicros = !ui.showMicros; render(); };
  $$("[data-add]").forEach((b) => (b.onclick = () => addSheet(b.dataset.add)));
  $$("[data-entry]").forEach((b) => (b.onclick = () => entrySheet(data.entries[b.dataset.entry])));
  $("#fab").onclick = () => addSheet(guessMeal());
};
function guessMeal() { const h = new Date().getHours(); return h < 11 ? "matin" : h < 15 ? "midi" : h < 18 ? "snack" : "soir"; }

/* ------------------------------------------------------------------ ajout au journal */
function resultRow(it, extra = "") {
  const badge = { ciqual: "Ciqual", food: it.food && it.food.src === "off" ? "Scanné" : "Ma fiche", recipe: "Plat" }[it.kind];
  const kc = it.kind === "recipe" ? fmt(it.rt.portion.kcal) + " kcal/portion" : fmt(it.per100.kcal) + " kcal/100 g";
  return `<button class="result" data-ref="${it.ref}"><span class="result-name">${esc(it.name)}<small>${esc(extra || it.sub || "")}</small></span><span class="result-side"><i class="badge b-${it.kind}">${badge}</i><small class="num">${kc}</small></span></button>`;
}
function addSheet(meal) {
  const s = sheet("Ajouter", `
    <div class="searchbar">${ic("search")}<input id="q" type="search" placeholder="Rechercher : tomate, pancake, riz cuit…" autocomplete="off" enterkeyhint="search"></div>
    <div class="quick">
      <button class="btn" id="scanBtn">${ic("scan")} Scanner</button>
      <button class="btn" id="labelBtn">${ic("camera")} Étiquette</button>
      <button class="btn" id="newBtn">${ic("plus")} Nouvelle fiche</button>
    </div>
    <div id="res"></div>`, { wide: true });
  const show = () => {
    const q = s.$("#q").value;
    if (!q.trim()) {
      const rc = recents();
      s.$("#res").innerHTML = rc.length ? `<h4 class="list-hd">Récents</h4>` + rc.map((r) => resultRow(r.it, "Dernière fois : " + qtyLabel(r.last))).join("") : `<p class="empty">Cherche un aliment de la base Ciqual (aliments bruts et plats courants), un de tes plats, ou scanne un code-barres.</p>`;
    } else {
      const res = search(q);
      s.$("#res").innerHTML = res.length ? res.map((it) => resultRow(it)).join("") : `<p class="empty">Rien trouvé pour « ${esc(q)} ». Essaie un autre mot, ou crée une fiche.</p>`;
    }
    s.$$("[data-ref]").forEach((b) => (b.onclick = () => qtySheet(item(b.dataset.ref), { meal, onDone: () => s.close() })));
  };
  s.$("#q").oninput = show; show();
  setTimeout(() => s.$("#q").focus(), 250);
  s.$("#scanBtn").onclick = () => scanFlow((ref) => qtySheet(item(ref), { meal, onDone: () => s.close() }));
  s.$("#labelBtn").onclick = () => foodForm(null, { autoPhoto: true, onSaved: (f) => qtySheet(item("f:" + f.id), { meal, onDone: () => s.close() }) });
  s.$("#newBtn").onclick = () => foodForm({ name: s.$("#q").value.trim() }, { onSaved: (f) => qtySheet(item("f:" + f.id), { meal, onDone: () => s.close() }) });
}
function unitOptions(it) {
  if (it.kind === "recipe") {
    const o = [{ id: "p", label: "portion(s)" }];
    if (it.rt.weight) o.push({ id: "g", label: "grammes" });
    return o;
  }
  return [{ id: "g", label: "grammes" }, ...(it.units || []).map((u, i) => ({ id: "u" + i, label: `${u.n} (${fmt(u.g)} g)`, n: u.n, g: u.g }))];
}
function nutGrid(n, compact) {
  const keys = compact ? ["kcal", "prot", "glu", "lip"] : ["kcal", "prot", "glu", "lip", "fib"];
  return `<div class="nutgrid">${keys.map((k) => { const d = NUTS.find((x) => x.k === k); return `<div class="nut n-${k}"><b class="num">${fmt(n[k] || 0, k === "kcal" ? 0 : 1)}</b><span>${k === "kcal" ? "kcal" : d.l.toLowerCase()}</span></div>`; }).join("")}</div>`;
}
// choisir la quantité (nouvel ajout ou modification d'une ligne)
function qtySheet(it, { meal, entry, onDone } = {}) {
  if (!it) return toast("Élément introuvable.");
  const opts = unitOptions(it);
  let unit = entry ? (entry.unit === "u" ? (opts.find((o) => o.n === entry.un) || opts[0]).id : entry.unit) : opts[0].id;
  if (!opts.find((o) => o.id === unit)) unit = opts[0].id;
  let qty = entry ? entry.qty : (unit === "p" ? 1 : null);
  if (!entry && unit === "g" && it.kind !== "recipe") { const last = recents(200).find((r) => r.it.ref === it.ref); if (last && last.last.unit === "g") qty = last.last.qty; }
  let m = entry ? entry.meal : meal || guessMeal();
  const canFix = it.kind === "ciqual" || (it.kind === "food" && it.food.src === "off");
  const s = sheet(entry ? "Modifier" : "Quantité", `
    <div class="qty-hd"><h3>${esc(it.name)}</h3><p class="soft">${esc(it.sub || "")}</p></div>
    <div class="qty-row">
      <input id="qty" class="big-input num" type="text" inputmode="decimal" value="${qty != null ? String(qty).replace(".", ",") : ""}" placeholder="${unit === "p" ? "1" : "ex. 120"}" aria-label="Quantité">
      <select id="unit" aria-label="Unité">${opts.map((o) => `<option value="${o.id}" ${o.id === unit ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>
    </div>
    ${it.kind === "recipe" ? `<p class="soft small">Plat de ${fmt(it.rt.portions)} portion${it.rt.portions > 1 ? "s" : ""}${it.rt.weight ? ` · ${fmt(it.rt.weight)} g au total${it.recipe.cooked ? " une fois cuit" : ""}` : ""}.</p>` : ""}
    <div id="prev"></div>
    <div class="chips">${MEALS.map((x) => `<button class="chip ${x.k === m ? "on" : ""}" data-meal="${x.k}">${x.l}</button>`).join("")}</div>
    <div class="row end">
      ${entry ? `<button class="btn danger" id="del">${ic("trash")} Supprimer</button>` : ""}
      <button class="btn pri" id="ok">${entry ? "Enregistrer" : "Ajouter"}</button>
    </div>
    ${canFix ? `<button class="linkbtn" id="fix">${ic("edit")} Les valeurs ne correspondent pas à ton étiquette ? Corriger</button>` : ""}
    ${it.kind === "food" && it.food.src !== "off" ? `<button class="linkbtn" id="edit">${ic("edit")} Modifier la fiche</button>` : ""}
    ${it.kind === "recipe" ? `<button class="linkbtn" id="editR">${ic("edit")} Modifier le plat</button>` : ""}`);
  const cur = () => { const o = opts.find((x) => x.id === s.$("#unit").value); return { q: num(s.$("#qty").value), u: o.id === "g" || o.id === "p" ? o.id : "u", o }; };
  const upd = () => { const c = cur(); s.$("#prev").innerHTML = nutGrid(nutOf(it, c.q || 0, c.u, c.o.g)); };
  s.$("#qty").oninput = upd; s.$("#unit").onchange = upd; upd();
  setTimeout(() => { const q = s.$("#qty"); q.focus(); q.select(); }, 250);
  s.$$("[data-meal]").forEach((b) => (b.onclick = () => { m = b.dataset.meal; s.$$("[data-meal]").forEach((x) => x.classList.toggle("on", x === b)); }));
  s.$("#ok").onclick = () => {
    const c = cur();
    if (!(c.q > 0)) { s.$("#qty").focus(); return toast("Indique une quantité."); }
    const e = entry || { id: uid(), day: ui.day, c: now() };
    Object.assign(e, { ref: it.ref, name: it.name, qty: c.q, unit: c.u, meal: m });
    if (c.u === "u") { e.un = c.o.n; e.ug = c.o.g; } else { delete e.un; delete e.ug; }
    touch(e); data.entries[e.id] = e;
    s.close(); onDone && onDone(); changed();
    toast(entry ? "Modifié." : `Ajouté : ${it.name}`);
  };
  if (entry) s.$("#del").onclick = () => { entry.del = true; touch(entry); s.close(); changed(); toast("Supprimé."); };
  if (canFix) s.$("#fix").onclick = () => {
    const base = it.kind === "ciqual" ? { name: it.name, per100: { ...it.per100 }, base: it.ref } : { ...JSON.parse(JSON.stringify(it.food)), id: undefined, src: "perso", base: it.ref };
    foodForm(base, { isFix: true, onSaved: (f) => { s.close(); qtySheet(item("f:" + f.id), { meal: m, entry: entry ? Object.assign(entry, {}) : null, onDone }); } });
  };
  if (s.$("#edit")) s.$("#edit").onclick = () => foodForm(it.food, { onSaved: () => { s.close(); qtySheet(item(it.ref), { meal: m, entry, onDone }); } });
  if (s.$("#editR")) s.$("#editR").onclick = () => { s.close(); recipeForm(it.recipe); };
}
function entrySheet(e) { if (e) qtySheet(item(e.ref) || { ref: e.ref, kind: "food", name: e.name || "Élément supprimé", per100: {}, units: [], food: { src: "perso" } }, { entry: e }); }

/* ------------------------------------------------------------------ scan de code-barres */
let zxingLoaded = null;
function loadZxing() {
  if (window.ZXing) return Promise.resolve();
  if (!zxingLoaded) zxingLoaded = new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "vendor/zxing.min.js"; sc.onload = res; sc.onerror = () => rej(new Error("lecteur de code-barres indisponible")); document.head.appendChild(sc); });
  return zxingLoaded;
}
function scanFlow(onRef) {
  let reader = null, done = false;
  const s = sheet("Scanner un code-barres", `
    <div class="scanbox"><video id="vid" playsinline muted autoplay></video><div class="scanline"></div></div>
    <p class="soft center" id="scanMsg">Vise le code-barres du produit.</p>
    <div class="row"><input id="code" class="grow" type="text" inputmode="numeric" placeholder="Ou tape le code (13 chiffres)" autocomplete="off"><button class="btn pri" id="go">OK</button></div>`,
    { onClose: () => { done = true; try { reader && reader.reset(); } catch {} } });
  const found = async (code) => {
    if (done) return; done = true; try { reader && reader.reset(); } catch {}
    code = String(code).replace(/\D/g, "");
    if (!code) return;
    const mine = foodByBarcode(code);
    if (mine) { s.close(); return onRef("f:" + mine.id); }
    s.$("#scanMsg").textContent = "Recherche du produit " + code + "…";
    let p = null, err = null;
    try { p = await offLookup(code); } catch (e) { err = e; }
    s.close();
    if (p && p.complete) {
      const f = { id: uid(), src: "off", barcode: code, name: p.name || "Produit " + code, brand: p.brand, per100: p.per100, units: p.units };
      touch(f); data.foods[f.id] = f; changed();
      return onRef("f:" + f.id);
    }
    const why = err ? "Open Food Facts ne répond pas pour l'instant." : p ? "La fiche Open Food Facts de ce produit est incomplète." : "Ce produit n'est pas dans Open Food Facts.";
    toast(why + " Crée ta fiche à partir de l'étiquette.", 4500);
    foodForm({ barcode: code, name: p ? p.name : "", brand: p ? p.brand : "", per100: p ? p.per100 : {}, units: p ? p.units : [] }, { onSaved: (f) => onRef("f:" + f.id) });
  };
  s.$("#go").onclick = () => found(s.$("#code").value);
  s.$("#code").onkeydown = (e) => { if (e.key === "Enter") found(s.$("#code").value); };
  loadZxing().then(() => {
    if (done) return;
    const hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
    reader = new ZXing.BrowserMultiFormatReader(hints, 300);
    return reader.decodeFromConstraints({ video: { facingMode: "environment", width: { ideal: 1280 } } }, s.$("#vid"), (res) => { if (res) found(res.getText()); });
  }).catch((e) => { s.$("#scanMsg").textContent = "Caméra indisponible (" + (e.name === "NotAllowedError" ? "accès refusé" : e.message || e.name) + "). Tape le code à la main."; });
}

/* ------------------------------------------------------------------ fiche aliment */
function numField(k, l, u, v) { return `<label class="nf"><span>${esc(l)}</span><input data-n="${k}" type="text" inputmode="decimal" value="${v != null ? String(v).replace(".", ",") : ""}" placeholder="–"><em>${u}</em></label>`; }
function foodForm(f, { onSaved, autoPhoto, isFix } = {}) {
  f = f ? JSON.parse(JSON.stringify(f)) : {};
  const isNew = !f.id || !data.foods[f.id];
  const per = f.per100 || {};
  const hasKey = !!aiCfg().key;
  let photo = null; // data URL jpeg de l'étiquette
  const s = sheet(isFix ? "Corriger la fiche" : isNew ? "Nouvelle fiche" : "Modifier la fiche", `
    ${isFix ? `<p class="info">Ta version remplacera celle de ${f.base && f.base.startsWith("c:") ? "Ciqual" : "Open Food Facts"} dans tes recherches et tes scans. L'original n'est pas modifié.</p>` : ""}
    <div class="photo-zone" id="pz">
      <button class="btn" id="photoBtn">${ic("camera")} Photographier l'étiquette</button>
      <div id="pPrev"></div>
      ${hasKey ? "" : `<p class="soft small">Sans clé Claude (Réglages), la photo s'affiche ici pour recopier les valeurs facilement.</p>`}
    </div>
    <label class="field"><span>Nom</span><input id="fName" value="${esc(f.name || "")}" placeholder="ex. Skyr nature" autocomplete="off"></label>
    <div class="two">
      <label class="field"><span>Marque</span><input id="fBrand" value="${esc(f.brand || "")}" autocomplete="off"></label>
      <label class="field"><span>Code-barres</span><input id="fCode" value="${esc(f.barcode || "")}" inputmode="numeric" autocomplete="off"></label>
    </div>
    <h4 class="list-hd">Valeurs pour 100 g (ou 100 ml)</h4>
    <div class="nfs">${NUTS.map((n) => numField(n.k, n.l, n.u, per[n.k])).join("")}</div>
    <details class="micro-det" ${MICROS.some((m) => per[m.k] != null) ? "open" : ""}><summary>Vitamines et minéraux (facultatif)</summary>
      <div class="nfs">${MICROS.map((n) => numField(n.k, n.l, n.u, per[n.k])).join("")}</div></details>
    <h4 class="list-hd">Unités pratiques (facultatif)</h4>
    <p class="soft small">Pour saisir « 1 pot » ou « 2 tranches » au lieu des grammes.</p>
    <div id="units">${[0, 1, 2].map((i) => { const u = (f.units || [])[i] || {}; return `<div class="unit-row"><input data-un="${i}" value="${esc(u.n || "")}" placeholder="${["pot", "tranche", "biscuit"][i]}" autocomplete="off"><span>=</span><input data-ug="${i}" type="text" inputmode="decimal" value="${u.g ? String(u.g).replace(".", ",") : ""}" placeholder="g"><span>g</span></div>`; }).join("")}</div>
    <div class="row end sticky-actions">
      ${!isNew ? `<button class="btn danger" id="del">${ic("trash")}</button>` : ""}
      <button class="btn pri" id="save">Enregistrer la fiche</button>
    </div>`, { wide: true });
  const fill = (r) => {
    if (r.name && !s.$("#fName").value.trim()) s.$("#fName").value = r.name;
    if (r.brand && !s.$("#fBrand").value.trim()) s.$("#fBrand").value = r.brand;
    for (const k of ALLK) { const inp = s.$(`[data-n="${k}"]`); if (r.per100[k] != null && inp) { inp.value = String(r.per100[k]).replace(".", ","); inp.classList.add("filled"); } }
    if (MICROS.some((m) => r.per100[m.k] != null)) s.$(".micro-det").open = true;
    if (r.portion_g && !s.$('[data-ug="0"]').value) { s.$('[data-un="0"]').value = s.$('[data-un="0"]').value || "portion"; s.$('[data-ug="0"]').value = String(r.portion_g).replace(".", ","); }
  };
  const takePhoto = async () => {
    const file = await pickPhoto(); if (!file) return;
    try {
      const big = await fileToJpeg(file, 1600, 0.85);
      photo = await fileToJpeg(file, 1000, 0.72);
      s.$("#pPrev").innerHTML = `<img class="label-img" src="${big}" alt="Photo de l'étiquette">`;
      if (!aiCfg().key) return;
      s.$("#pPrev").insertAdjacentHTML("beforeend", `<p class="soft center" id="aiMsg">${ic("spark")} Lecture de l'étiquette par Claude…</p>`);
      try {
        const r = await readLabel(big.split(",")[1]);
        fill(r);
        s.$("#aiMsg").innerHTML = `${ic("spark")} Valeurs remplies. Vérifie-les avec la photo avant d'enregistrer.`;
      } catch (e) {
        const msg = e.message === "NO_KEY" ? "pas de clé" : e.message;
        s.$("#aiMsg").textContent = `Lecture automatique impossible (${msg}). Recopie les valeurs à l'aide de la photo.`;
      }
    } catch (e) { toast("Photo illisible : " + e.message); }
  };
  s.$("#photoBtn").onclick = takePhoto;
  if (autoPhoto) setTimeout(takePhoto, 300);
  s.$("#save").onclick = async () => {
    const name = s.$("#fName").value.trim();
    if (!name) { s.$("#fName").focus(); return toast("Donne un nom à la fiche."); }
    const per100 = {};
    for (const k of ALLK) { const v = num(s.$(`[data-n="${k}"]`).value); if (v != null) per100[k] = v; }
    if (per100.kcal == null) {
      if (per100.prot != null || per100.glu != null || per100.lip != null) per100.kcal = Math.round((per100.prot || 0) * 4 + (per100.glu || 0) * 4 + (per100.lip || 0) * 9 + (per100.fib || 0) * 2);
      else { s.$('[data-n="kcal"]').focus(); return toast("Indique au moins les calories."); }
    }
    const units = [0, 1, 2].map((i) => ({ n: s.$(`[data-un="${i}"]`).value.trim(), g: num(s.$(`[data-ug="${i}"]`).value) })).filter((u) => u.n && u.g > 0);
    const out = isNew ? { id: uid(), src: "perso" } : data.foods[f.id];
    Object.assign(out, { name, brand: s.$("#fBrand").value.trim(), barcode: s.$("#fCode").value.replace(/\D/g, ""), per100, units, src: "perso" });
    if (f.base) out.base = f.base;
    touch(out); data.foods[out.id] = out;
    // une fiche perso avec le même code-barres remplace la version Open Food Facts mise en cache
    if (out.barcode) for (const o of Object.values(data.foods)) if (o.id !== out.id && o.src === "off" && o.barcode === out.barcode && !o.del) { o.del = true; touch(o); }
    if (photo && store.mode === "gh") {
      try { await GH.putFile(`photos/${out.id}-${Date.now().toString(36)}.jpg`, photo.split(",")[1]); out.photo = true; }
      catch { toast("Fiche enregistrée, mais la photo n'a pas pu être envoyée sur GitHub."); }
    }
    s.close(); changed(); toast("Fiche enregistrée.");
    onSaved && onSaved(out);
  };
  if (!isNew) s.$("#del").onclick = () => confirmBox(`Supprimer la fiche « ${esc(f.name)} » ? Les repas déjà notés avec elle restent comptés.`, "Supprimer", () => { const o = data.foods[f.id]; o.del = true; touch(o); s.close(); changed(); });
}

/* ------------------------------------------------------------------ plats */
function viewPlats() {
  const list = Object.values(data.recipes).filter((r) => !r.del).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return `<h1 class="page-title">Mes plats</h1>
  <p class="soft">Compose une fois ton plat (rougail, pancake protéiné…), puis ajoute-le en une touche : 1 portion, 2 portions, ou un poids.</p>
  <button class="btn pri block" id="newR">${ic("plus")} Nouveau plat</button>
  ${list.length ? `<div class="card list">${list.map((r) => { const rt = recipeTotals(r); return `<button class="result" data-r="${r.id}"><span class="result-name">${esc(r.name)}<small>${(r.items || []).length} ingrédient${(r.items || []).length > 1 ? "s" : ""} · ${fmt(rt.portions)} portion${rt.portions > 1 ? "s" : ""}${rt.portionG ? " de " + fmt(rt.portionG) + " g" : ""}</small></span><span class="result-side"><b class="num">${fmt(rt.portion.kcal)}</b><small>kcal/portion</small></span></button>`; }).join("")}</div>` : `<p class="empty">Aucun plat pour l'instant.</p>`}`;
}
bind.plats = () => {
  $("#newR").onclick = () => recipeForm(null);
  $$("[data-r]").forEach((b) => (b.onclick = () => recipeForm(data.recipes[b.dataset.r])));
};
function recipeForm(r) {
  const isNew = !r || !data.recipes[r.id];
  const w = r ? JSON.parse(JSON.stringify(r)) : { id: uid(), name: "", items: [], portions: 1, cooked: null };
  const s = sheet(isNew ? "Nouveau plat" : "Modifier le plat", `
    <label class="field"><span>Nom du plat</span><input id="rName" value="${esc(w.name)}" placeholder="ex. Pancake protéiné" autocomplete="off"></label>
    <h4 class="list-hd">Ingrédients (poids crus, tels que pesés)</h4>
    <div id="ings"></div>
    <button class="btn block" id="addIng">${ic("plus")} Ajouter un ingrédient</button>
    <div class="two">
      <label class="field"><span>Nombre de portions</span><input id="rPort" type="text" inputmode="decimal" value="${String(w.portions || 1).replace(".", ",")}"></label>
      <label class="field"><span>Poids total cuit (g)</span><input id="rCooked" type="text" inputmode="decimal" value="${w.cooked ? String(w.cooked).replace(".", ",") : ""}" placeholder="facultatif"></label>
    </div>
    <p class="soft small">Le poids cuit permet ensuite de noter « 350 g de rougail » : pèse la marmite (sans la marmite !) une fois le plat prêt. Sinon, on compte en portions.</p>
    <div id="rSum"></div>
    <div class="row end sticky-actions">
      ${!isNew ? `<button class="btn danger" id="del">${ic("trash")}</button><button class="btn" id="dup">Dupliquer</button>` : ""}
      <button class="btn pri" id="save">Enregistrer le plat</button>
    </div>`, { wide: true });
  const readMeta = () => { w.name = s.$("#rName").value.trim(); w.portions = num(s.$("#rPort").value) || 1; w.cooked = num(s.$("#rCooked").value); };
  const draw = () => {
    s.$("#ings").innerHTML = w.items.length ? w.items.map((ing, i) => { const it = item(ing.ref); const kc = it && it.kind !== "recipe" ? (it.per100.kcal || 0) * ing.g / 100 : 0; return `<div class="ing">
      <span class="ing-name">${esc(it ? it.name : "Aliment supprimé")}<small class="num">${fmt(kc)} kcal</small></span>
      <input data-ig="${i}" type="text" inputmode="decimal" value="${String(ing.g).replace(".", ",")}" aria-label="Grammes"><span class="soft">g</span>
      <button class="icon-btn" data-rm="${i}" aria-label="Retirer">${ic("x")}</button></div>`; }).join("") : `<p class="empty small">Ajoute les ingrédients avec leur poids.</p>`;
    s.$$("[data-ig]").forEach((inp) => (inp.oninput = () => { w.items[+inp.dataset.ig].g = num(inp.value) || 0; sum(); }));
    s.$$("[data-rm]").forEach((b) => (b.onclick = () => { w.items.splice(+b.dataset.rm, 1); draw(); }));
    sum();
  };
  const sum = () => {
    readMeta();
    const rt = recipeTotals(w);
    s.$("#rSum").innerHTML = w.items.length ? `<div class="card inner"><h4 class="list-hd">Une portion${rt.portionG ? " (" + fmt(rt.portionG) + " g)" : ""}</h4>${nutGrid(rt.portion)}
      <p class="soft small">Plat entier : ${fmt(rt.tot.kcal)} kcal · ${fmt(rt.raw)} g d'ingrédients${w.cooked ? " → " + fmt(w.cooked) + " g cuit" : ""}.</p></div>` : "";
  };
  s.$("#rPort").oninput = sum; s.$("#rCooked").oninput = sum;
  s.$("#addIng").onclick = () => pickFood((it) => { w.items.push({ ref: it.ref, g: 100 }); draw(); setTimeout(() => { const l = s.$$("[data-ig]").pop(); l && (l.focus(), l.select()); }, 50); });
  draw();
  s.$("#save").onclick = () => {
    readMeta();
    if (!w.name) { s.$("#rName").focus(); return toast("Donne un nom au plat."); }
    if (!w.items.length) return toast("Ajoute au moins un ingrédient.");
    w.items = w.items.filter((i) => i.g > 0);
    touch(w); data.recipes[w.id] = w; s.close(); changed(); toast("Plat enregistré.");
  };
  if (!isNew) {
    s.$("#del").onclick = () => confirmBox(`Supprimer le plat « ${esc(w.name)} » ? Les repas déjà notés restent comptés.`, "Supprimer", () => { const o = data.recipes[w.id]; o.del = true; touch(o); s.close(); changed(); });
    s.$("#dup").onclick = () => { readMeta(); s.close(); recipeForm({ ...JSON.parse(JSON.stringify(w)), id: uid(), name: w.name + " (copie)", u: undefined }); };
  }
}
function pickFood(onPick) {
  const s = sheet("Choisir un ingrédient", `
    <div class="searchbar">${ic("search")}<input id="q" type="search" placeholder="Rechercher un aliment" autocomplete="off"></div>
    <div class="quick"><button class="btn" id="scanBtn">${ic("scan")} Scanner</button><button class="btn" id="newBtn">${ic("plus")} Nouvelle fiche</button></div>
    <div id="res"></div>`, { wide: true });
  const show = () => {
    const q = s.$("#q").value;
    const list = q.trim() ? search(q, { recipes: false }) : recents(30).map((r) => r.it).filter((it) => it.kind !== "recipe");
    s.$("#res").innerHTML = (q.trim() ? "" : list.length ? `<h4 class="list-hd">Récents</h4>` : "") + list.map((it) => resultRow(it)).join("");
    s.$$("[data-ref]").forEach((b) => (b.onclick = () => { s.close(); onPick(item(b.dataset.ref)); }));
  };
  s.$("#q").oninput = show; show(); setTimeout(() => s.$("#q").focus(), 250);
  s.$("#scanBtn").onclick = () => scanFlow((ref) => { s.close(); onPick(item(ref)); });
  s.$("#newBtn").onclick = () => foodForm({ name: s.$("#q").value.trim() }, { onSaved: (f) => { s.close(); onPick(item("f:" + f.id)); } });
}

/* ------------------------------------------------------------------ mes aliments */
function viewFoods() {
  const q = norm(ui.foodQ);
  const list = Object.values(data.foods).filter((f) => !f.del && (!q || norm(f.name + " " + (f.brand || "")).includes(q))).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const mine = list.filter((f) => f.src !== "off"), off = list.filter((f) => f.src === "off");
  const row = (f) => `<button class="result" data-f="${f.id}"><span class="result-name">${esc(f.name)}<small>${esc([f.brand, f.barcode].filter(Boolean).join(" · "))}</small></span><span class="result-side">${f.base ? `<i class="badge b-fix">Corrigée</i>` : ""}<small class="num">${fmt(f.per100.kcal)} kcal/100 g</small></span></button>`;
  return `<h1 class="page-title">Mes aliments</h1>
  <p class="soft">Tes fiches passent toujours avant Ciqual et Open Food Facts.</p>
  <div class="row"><button class="btn pri grow" id="newF">${ic("plus")} Nouvelle fiche</button><button class="btn grow" id="labelF">${ic("camera")} Depuis une étiquette</button></div>
  <div class="searchbar">${ic("search")}<input id="fq" type="search" value="${esc(ui.foodQ)}" placeholder="Filtrer" autocomplete="off"></div>
  <h4 class="list-hd">Mes fiches (${mine.length})</h4>
  ${mine.length ? `<div class="card list">${mine.map(row).join("")}</div>` : `<p class="empty small">Aucune fiche. Crée-en une à partir d'une étiquette, ou corrige un aliment au moment de l'ajouter.</p>`}
  <h4 class="list-hd">Produits scannés (Open Food Facts, ${off.length})</h4>
  ${off.length ? `<div class="card list">${off.map(row).join("")}</div>` : `<p class="empty small">Les produits scannés sont gardés ici, ils restent utilisables sans connexion.</p>`}`;
}
bind.foods = () => {
  $("#newF").onclick = () => foodForm(null);
  $("#labelF").onclick = () => foodForm(null, { autoPhoto: true });
  $("#fq").oninput = (e) => { ui.foodQ = e.target.value; const p = e.target.selectionStart; render(); const i = $("#fq"); i.focus(); i.setSelectionRange(p, p); };
  $$("[data-f]").forEach((b) => (b.onclick = () => {
    const f = data.foods[b.dataset.f];
    if (f.src === "off") foodForm({ ...f, id: undefined, src: "perso", base: "f:" + f.id }, { isFix: true });
    else foodForm(f);
  }));
};

/* ------------------------------------------------------------------ bilan */
function viewBilan() {
  const n = ui.bilan, t = data.prefs.targets;
  const days = []; for (let i = n - 1; i >= 0; i--) days.push(addDays(today(), -i));
  const tots = days.map((d) => ({ d, t: dayTotals(d), has: entriesOf(d).length > 0 }));
  const filled = tots.filter((x) => x.has);
  const avg = {}; for (const x of filled) add(avg, x.t); for (const k in avg) avg[k] /= filled.length || 1;
  const max = Math.max(t.kcal * 1.25, ...tots.map((x) => x.t.kcal || 0));
  const W = 340, H = 170, pb = 22, bw = W / n;
  const yT = H - pb - (t.kcal / max) * (H - pb - 8);
  const bars = tots.map((x, i) => {
    const v = x.t.kcal || 0, h = (v / max) * (H - pb - 8), over = v > t.kcal * 1.05;
    const lab = n <= 7 ? parseDay(x.d).toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "") : (i % 5 === 0 ? parseDay(x.d).getDate() : "");
    return `<rect x="${i * bw + bw * 0.18}" y="${H - pb - h}" width="${bw * 0.64}" height="${Math.max(h, x.has ? 2 : 0)}" rx="${Math.min(4, bw * 0.2)}" class="${over ? "b-over" : "b-ok"}"><title>${dayLabel(x.d)} : ${fmt(v)} kcal</title></rect>
      <text x="${i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${lab}</text>`;
  }).join("");
  const onTarget = filled.filter((x) => Math.abs((x.t.kcal || 0) - t.kcal) <= t.kcal * 0.1).length;
  return `<h1 class="page-title">Bilan</h1>
  <div class="seg">${[7, 14, 30].map((k) => `<button data-b="${k}" class="${k === n ? "on" : ""}">${k} jours</button>`).join("")}</div>
  <section class="card">
    <h3>Calories par jour</h3>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calories par jour">${bars}
      <line x1="0" x2="${W}" y1="${yT}" y2="${yT}" class="target-line"/><text x="${W - 2}" y="${yT - 4}" text-anchor="end" class="target-txt">objectif ${fmt(t.kcal)}</text></svg>
    <p class="soft small">${filled.length} jour${filled.length > 1 ? "s" : ""} renseigné${filled.length > 1 ? "s" : ""} sur ${n} · ${onTarget} dans l'objectif (±10 %).</p>
  </section>
  <section class="card">
    <h3>Moyenne par jour renseigné</h3>
    ${filled.length ? `<div class="macros">${bar("kcal", "Calories", avg.kcal || 0, t.kcal, "kcal")}${bar("prot", "Protéines", avg.prot || 0, t.prot, "g")}${bar("glu", "Glucides", avg.glu || 0, t.glu, "g")}${bar("lip", "Lipides", avg.lip || 0, t.lip, "g")}${bar("fib", "Fibres", avg.fib || 0, t.fib, "g")}</div>
    <h4 class="list-hd">Vitamines et minéraux (moyenne)</h4>
    <div class="micros">${MICROS.map((m) => { const v = avg[m.k] || 0; return `<div class="micro"><div class="macro-top"><span>${m.l}</span><span class="num">${fmt(v / m.ajr * 100)} %</span></div><div class="track thin"><i style="width:${Math.min(v / m.ajr, 1) * 100}%"></i></div></div>`; }).join("")}</div>` : `<p class="empty">Pas encore de repas notés sur cette période.</p>`}
  </section>`;
}
bind.bilan = () => { $$("[data-b]").forEach((b) => (b.onclick = () => { ui.bilan = +b.dataset.b; render(); })); };

/* ------------------------------------------------------------------ réglages */
function viewPrefs() {
  const t = data.prefs.targets, c = ghCfg(), a = aiCfg();
  const implied = Math.round((t.prot || 0) * 4 + (t.glu || 0) * 4 + (t.lip || 0) * 9);
  return `<h1 class="page-title">Réglages</h1>
  <section class="card">
    <h3>Objectifs par jour</h3>
    <div class="nfs">${TARGETS.map((x) => `<label class="nf"><span>${x.l}</span><input data-t="${x.k}" type="text" inputmode="decimal" value="${t[x.k] ?? ""}"><em>${x.u}</em></label>`).join("")}</div>
    <p class="soft small" id="implied">Tes macros donnent ${fmt(implied)} kcal (4 kcal/g de protéines et de glucides, 9 kcal/g de lipides).</p>
    <button class="btn pri" id="saveT">Enregistrer les objectifs</button>
  </section>
  <section class="card">
    <h3>Synchronisation</h3>
    ${store.mode === "gh" ? `<p>Données dans le dépôt privé <b>${esc(c.owner)}/${esc(c.repo)}</b>. <span class="soft">${store.dirty ? "Modifications en attente d'envoi." : "À jour."}</span></p>
      <div class="row"><button class="btn" id="syncNow">${ic("cloud")} Synchroniser</button><button class="btn" id="cfgCode">Code pour un autre appareil</button></div>
      <button class="linkbtn" id="ghOut">Se déconnecter sur cet appareil</button>`
    : `<p>Données sur cet appareil seulement. Connecte un dépôt GitHub privé pour les retrouver sur tous tes appareils.</p><button class="btn pri" id="ghIn">Connecter GitHub</button>`}
  </section>
  <section class="card">
    <h3>Lecture automatique des étiquettes</h3>
    <p class="soft small">Avec une clé API Claude, une photo d'étiquette remplit la fiche toute seule. Sans clé, la photo reste affichée pour recopier les valeurs.</p>
    <label class="field"><span>Clé API Claude</span><input id="aiKey" type="password" value="${esc(a.key || "")}" placeholder="sk-ant-…" autocomplete="off"></label>
    <label class="field"><span>Modèle</span><input id="aiModel" value="${esc(a.model || DEFAULT_MODEL)}" autocomplete="off"></label>
    <div class="row"><button class="btn pri" id="aiSave">Enregistrer</button><button class="btn" id="aiTest">Tester</button>${a.key ? `<button class="btn danger" id="aiDel">Retirer la clé</button>` : ""}</div>
    <p class="soft small" id="aiMsg"></p>
  </section>
  <section class="card">
    <h3>Données</h3>
    <div class="row"><button class="btn" id="exp">Exporter (JSON)</button><button class="btn" id="imp">Importer</button></div>
    <p class="soft small">${Object.values(data.entries).filter((e) => !e.del).length} ligne(s) de repas · ${Object.values(data.foods).filter((f) => !f.del).length} fiche(s) · ${Object.values(data.recipes).filter((r) => !r.del).length} plat(s).</p>
  </section>
  <section class="card about">
    <h3>Sources</h3>
    <p class="small">Aliments bruts : Anses. 2025. Table de composition nutritionnelle des aliments Ciqual (ciqual.anses.fr). Produits emballés : Open Food Facts (openfoodfacts.org), base libre sous licence ODbL. Apports de référence : règlement UE n° 1169/2011.</p>
    <p class="small soft">Les valeurs de Ciqual sont des moyennes : pour un produit précis, l'étiquette fait foi.</p>
  </section>`;
}
bind.prefs = () => {
  const imp = () => { const t = {}; $$("[data-t]").forEach((i) => (t[i.dataset.t] = num(i.value) || 0)); return t; };
  $$("[data-t]").forEach((i) => (i.oninput = () => { const t = imp(); $("#implied").textContent = `Tes macros donnent ${fmt(t.prot * 4 + t.glu * 4 + t.lip * 9)} kcal (4 kcal/g de protéines et de glucides, 9 kcal/g de lipides).`; }));
  $("#saveT").onclick = () => { data.prefs.targets = imp(); touch(data.prefs); changed(); toast("Objectifs enregistrés."); };
  if ($("#ghIn")) $("#ghIn").onclick = () => ghDialog();
  if ($("#syncNow")) $("#syncNow").onclick = () => sync({ quiet: false });
  if ($("#ghOut")) $("#ghOut").onclick = () => confirmBox("Se déconnecter de GitHub sur cet appareil ? Les données restent dans le dépôt.", "Se déconnecter", () => {
    localStorage.removeItem(LS.cfg); localStorage.removeItem(LS.data); localStorage.removeItem(LS.dirty); localStorage.removeItem(LS.sha); localStorage.removeItem(LS.mode);
    data = null; store.mode = null; render();
  });
  if ($("#cfgCode")) $("#cfgCode").onclick = cfgCodeSheet;
  const msg = (m) => ($("#aiMsg").textContent = m);
  $("#aiSave").onclick = () => { const key = $("#aiKey").value.trim(), model = $("#aiModel").value.trim() || DEFAULT_MODEL; if (key) localStorage.setItem(LS.ai, JSON.stringify({ key, model })); else localStorage.removeItem(LS.ai); toast("Enregistré."); render(); };
  $("#aiTest").onclick = async () => {
    const key = $("#aiKey").value.trim(), model = $("#aiModel").value.trim() || DEFAULT_MODEL;
    if (!key) return msg("Colle d'abord une clé.");
    localStorage.setItem(LS.ai, JSON.stringify({ key, model }));
    msg("Test en cours…");
    try { await claudeCall([{ type: "text", text: "Réponds juste OK." }], 5); msg("La clé fonctionne."); }
    catch (e) { msg("Échec : " + (e.message === "NO_KEY" ? "pas de clé" : e.message) + "."); }
  };
  if ($("#aiDel")) $("#aiDel").onclick = () => { localStorage.removeItem(LS.ai); toast("Clé retirée : la saisie se fera à la main."); render(); };
  $("#exp").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })); a.download = "100-natty-" + today() + ".json"; a.click(); };
  $("#imp").onclick = () => { const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json"; i.onchange = async () => {
    try { const j = JSON.parse(await i.files[0].text()); if (j.app !== "100-natty") throw new Error("ce n'est pas un fichier 100 % Natty"); data = merge(j, data); changed(); toast("Importé (fusionné avec les données actuelles)."); }
    catch (e) { toast("Import impossible : " + e.message); } }; i.click(); };
};

/* ------------------------------------------------------------------ connexion */
function cfgCodeSheet() {
  const c = ghCfg(), a = aiCfg();
  const code = "NATTY1:" + btoa(unescape(encodeURIComponent(JSON.stringify({ o: c.owner, r: c.repo, t: c.token, k: a.key || undefined, m: a.model || undefined }))));
  const s = sheet("Code pour un autre appareil", `
    <p>Copie ce code et envoie-le sur l'autre appareil (AirDrop, note partagée…). Dans 100 % Natty, choisis « Coller un code de configuration ».</p>
    <p class="warn-box">Ce code contient le jeton GitHub${a.key ? " et la clé Claude" : ""} : il donne accès aux données. Ne le partage qu'avec toi-même ou Natty, et supprime le message après usage.</p>
    <textarea id="code" class="code" readonly rows="5">${esc(code)}</textarea>
    <button class="btn pri block" id="copy">Copier</button>`);
  s.$("#copy").onclick = async () => { try { await navigator.clipboard.writeText(code); toast("Code copié."); } catch { s.$("#code").select(); toast("Sélectionne et copie le code."); } };
}
function parseCfgCode(txt) {
  const m = String(txt || "").trim().match(/^NATTY1:([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  try { const j = JSON.parse(decodeURIComponent(escape(atob(m[1])))); return { gh: { owner: j.o, repo: j.r, token: j.t }, ai: j.k ? { key: j.k, model: j.m || DEFAULT_MODEL } : null }; } catch { return null; }
}
async function connectGH(c, ai) {
  const err = await GH.test(c);
  if (err) return err;
  localStorage.setItem(LS.cfg, JSON.stringify(c));
  if (ai) localStorage.setItem(LS.ai, JSON.stringify(ai));
  const local = data; // données locales éventuelles (mode essai) : fusionnées avec celles du dépôt
  try {
    const remote = await GH.read(c);
    data = remote ? (local ? merge(local, remote.json) : remote.json) : (local || emptyData());
    store.sha = remote ? remote.sha : null;
    store.mode = "gh"; store.dirty = !remote || !!local;
    localStorage.setItem(LS.mode, "gh"); saveLocal();
    ui.tab = "day"; render();
    if (store.dirty) await sync();
    else setStatus("ok");
    toast(remote ? "Connecté : données chargées." : "Connecté : le dépôt est prêt.");
    return null;
  } catch (e) { localStorage.removeItem(LS.cfg); return "Lecture impossible : " + e.message; }
}
function ghDialog() {
  const c = ghCfg() || {};
  const s = sheet("Connecter GitHub", `
    <p class="soft">Les données vont dans un dépôt <b>privé</b>. Le jeton reste sur cet appareil.</p>
    <label class="field"><span>Pseudo GitHub</span><input id="o" value="${esc(c.owner || "VictorienN14")}" autocomplete="off" autocapitalize="off"></label>
    <label class="field"><span>Dépôt privé des données</span><input id="r" value="${esc(c.repo || "100-natty-donnees")}" autocomplete="off" autocapitalize="off"></label>
    <label class="field"><span>Jeton d'accès (github_pat_…)</span><input id="t" type="password" value="${esc(c.token || "")}" autocomplete="off"></label>
    <p class="err" id="err"></p>
    <button class="btn pri block" id="go">Se connecter</button>`);
  s.$("#go").onclick = async () => {
    const nc = { owner: s.$("#o").value.trim(), repo: s.$("#r").value.trim(), token: s.$("#t").value.trim() };
    if (!nc.owner || !nc.repo || !nc.token) return (s.$("#err").textContent = "Remplis les trois champs.");
    s.$("#err").textContent = "Vérification…";
    const err = await connectGH(nc);
    if (err) s.$("#err").textContent = err; else s.close();
  };
}
function codeDialog() {
  const s = sheet("Coller un code de configuration", `
    <p class="soft">Colle le code généré sur l'autre appareil (Réglages › Synchronisation › Code pour un autre appareil).</p>
    <textarea id="code" class="code" rows="5" placeholder="NATTY1:…" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
    <p class="err" id="err"></p>
    <button class="btn pri block" id="go">Valider</button>`);
  s.$("#go").onclick = async () => {
    const p = parseCfgCode(s.$("#code").value);
    if (!p) return (s.$("#err").textContent = "Code non reconnu : vérifie qu'il est complet (il commence par NATTY1:).");
    s.$("#err").textContent = "Connexion…";
    const err = await connectGH(p.gh, p.ai);
    if (err) s.$("#err").textContent = err; else s.close();
  };
}
function renderWelcome() {
  $("#tabs").hidden = true; setStatus("");
  $("#main").innerHTML = `<section class="welcome">
    <div class="logo-big" aria-hidden="true">100<span>%</span></div>
    <h1>100 % Natty</h1>
    <p>Tes repas, tes calories, tes macros. Que du naturel.</p>
    <button class="btn pri block" id="wCode">Coller un code de configuration</button>
    <button class="btn block" id="wGh">Connecter GitHub</button>
    <button class="linkbtn" id="wLocal">Essayer sans compte (données sur cet appareil)</button>
  </section>`;
  $("#wCode").onclick = codeDialog;
  $("#wGh").onclick = ghDialog;
  $("#wLocal").onclick = () => { data = emptyData(); store.mode = "local"; localStorage.setItem(LS.mode, "local"); saveLocal(); render(); };
}

/* ------------------------------------------------------------------ démarrage */
async function boot() {
  $$("#tabs button").forEach((b) => (b.onclick = () => goTab(b.dataset.tab)));
  await loadCiqual();
  const mode = localStorage.getItem(LS.mode);
  try { const d = JSON.parse(localStorage.getItem(LS.data) || "null"); if (d) data = migrate(d); } catch {}
  if (mode === "gh" && ghCfg()) {
    store.mode = "gh"; store.sha = localStorage.getItem(LS.sha) || null; store.dirty = !!localStorage.getItem(LS.dirty);
    if (!data) data = emptyData();
    render(); sync();
  } else if (mode === "local" && data) { store.mode = "local"; render(); }
  else { data = null; render(); }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}
// pour les tests
window.NATTY = { merge, recipeTotals, nutOf, item, search, dayTotals, parseCfgCode, get data() { return data; }, set data(v) { data = v; }, CQ, offLookup };
boot();
