// CSV export/import. One row per session. The CSV is a complete backup: importing it restores
// every field the app stores. Item columns follow the published QAB dataset naming
// (swc_1, swc_1_response, cs_anomia, ms_apraxia_of_speech, ...) so exports open cleanly in analysis tools.
import { computeSummary, CS_FEATURES, MODULES, parseScoreString } from "./scoring.js";

export const CSV_VERSION = 1;
const ITEM_GROUPS = [["swc", 8], ["sc", 12], ["pn", 6], ["rep", 6], ["read", 6]];
const LOC_IDS = ["loc1", "loc2", "loc3", "loc4", "loc5", "loc6", "loc7", "loc8"];
const NP_KEYS = ["no_spontaneous", "muttering", "stereotypies", "lt10wpm"];
const MEASURES = ["WC", "SC", "WF", "GC", "SMP", "Rep", "Read", "QAB"];

const META_COLS = ["SessionId", "Participant", "Date", "Time", "Form", "SessionNo", "Examiner", "ScoredBy", "Location", "Status",
  "CreatedAt", "UpdatedAt", "SkipLoc", "SkippedModules", "Notes"];

export function columns() {
  const cols = [...META_COLS, ...MEASURES];
  LOC_IDS.forEach((id, i) => cols.push(`loc_${i + 1}`, `loc_${i + 1}_note`));
  ["loc3", "loc4", "loc5"].forEach((id) => cols.push(`${id}_followup`));
  for (const [p, n] of ITEM_GROUPS) for (let i = 1; i <= n; i++) cols.push(`${p}_${i}_response`, `${p}_${i}`);
  CS_FEATURES.forEach((f) => cols.push(`cs_${f}`));
  cols.push("cs_topic", "cs_sample", "cs_pic1_response", "cs_pic2_response", "cs_not_possible");
  cols.push("ms_dysarthria", "ms_apraxia_of_speech");
  for (let i = 0; i < 5; i++) cols.push(`ms_task_${i + 1}_note`);
  cols.push("Log", "ScoringVersion", "AppVersion", "CsvVersion");
  return cols;
}

const scoreCell = (r) => (r && r.score != null ? `${r.score}${r.nr ? "nr" : r.tag || ""}` : "");

function cell(v) {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function sessionToRow(S) {
  const m = computeSummary(S).measures;
  const o = {
    SessionId: S.id, Participant: S.participant, Date: S.date, Time: S.time, Form: S.form, SessionNo: S.sessionNo,
    Examiner: S.examiner, ScoredBy: S.scoredBy, Location: S.location, Status: S.status,
    CreatedAt: S.createdAt, UpdatedAt: S.updatedAt, SkipLoc: S.skipLoc ? 1 : 0,
    SkippedModules: MODULES.filter((k) => S.skipped && S.skipped[k]).join(";"), Notes: S.notes,
  };
  for (const k of MEASURES) o[k] = m[k] == null ? "" : m[k].toFixed(2);
  LOC_IDS.forEach((id, i) => { o[`loc_${i + 1}`] = S.loc?.[id]?.score ?? ""; o[`loc_${i + 1}_note`] = S.loc?.[id]?.note ?? ""; });
  ["loc3", "loc4", "loc5"].forEach((id) => { o[`${id}_followup`] = (S.orient?.[id] || []).map((x) => x || "").join("|"); });
  for (const [p, n] of ITEM_GROUPS) for (let i = 1; i <= n; i++) {
    const r = S.responses?.[`${p}${i}`];
    o[`${p}_${i}_response`] = r?.text ?? ""; o[`${p}_${i}`] = scoreCell(r);
  }
  CS_FEATURES.forEach((f) => { o[`cs_${f}`] = S.cs?.[f] ?? ""; });
  const ci = S.csInfo || {};
  o.cs_topic = ci.topic ?? ""; o.cs_sample = ci.sample ?? ""; o.cs_pic1_response = ci.pic1 ?? ""; o.cs_pic2_response = ci.pic2 ?? "";
  o.cs_not_possible = NP_KEYS.filter((k) => S.csNotPossible && S.csNotPossible[k]).join(";");
  o.ms_dysarthria = S.ms?.dysarthria ?? ""; o.ms_apraxia_of_speech = S.ms?.apraxia ?? "";
  for (let i = 0; i < 5; i++) o[`ms_task_${i + 1}_note`] = S.msNotes?.[`t${i}`]?.text ?? "";
  o.Log = JSON.stringify(S.log || []); o.ScoringVersion = S.scoringVersion ?? ""; o.AppVersion = S.appVersion ?? ""; o.CsvVersion = CSV_VERSION;
  return o;
}

export function toCSV(sessions) {
  const cols = columns();
  const lines = [cols.map(cell).join(",")];
  for (const S of sessions) { const r = sessionToRow(S); lines.push(cols.map((c) => cell(r[c])).join(",")); }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

// ---------- parsing ----------
export function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = []; let row = [], f = "", q = false, i = 0;
  while (i < text.length) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; rows.push(row); row = []; }
    else f += c;
    i++;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

export function sessionsFromCSV(text) {
  const rows = parseCSV(text);
  if (rows.length < 1) throw new Error("The file is empty");
  const head = rows[0].map((h) => h.trim());
  if (!head.includes("SessionId") || !head.includes("Participant")) {
    throw new Error("This CSV was not exported from this app (no SessionId column)");
  }
  const out = [];
  for (const r of rows.slice(1)) {
    const g = Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""]));
    if (!g.SessionId) continue;
    const S = {
      id: g.SessionId, participant: g.Participant, date: g.Date, time: g.Time, form: Number(g.Form) || 1,
      sessionNo: Number(g.SessionNo) || 1, examiner: g.Examiner, scoredBy: g.ScoredBy, location: g.Location,
      status: g.Status || "in-progress", createdAt: g.CreatedAt || undefined, updatedAt: g.UpdatedAt || undefined,
      skipLoc: g.SkipLoc === "1", skipped: {}, loc: {}, orient: {}, responses: {}, cs: {}, csNotPossible: {},
      csInfo: { topic: g.cs_topic, sample: g.cs_sample, pic1: g.cs_pic1_response, pic2: g.cs_pic2_response },
      ms: {}, msNotes: {}, notes: g.Notes, log: [], scoringVersion: g.ScoringVersion, appVersion: g.AppVersion,
    };
    for (const k of (g.SkippedModules || "").split(";").filter(Boolean)) S.skipped[k] = true;
    LOC_IDS.forEach((id, i) => {
      const sc = g[`loc_${i + 1}`], note = g[`loc_${i + 1}_note`];
      S.loc[id] = {};
      if (sc !== "" && sc != null) S.loc[id].score = Number(sc);
      if (note) S.loc[id].note = note;
    });
    ["loc3", "loc4", "loc5"].forEach((id) => {
      const v = g[`${id}_followup`];
      if (v) S.orient[id] = v.split("|").map((x) => x || undefined);
    });
    for (const [p, n] of ITEM_GROUPS) for (let i = 1; i <= n; i++) {
      const resp = {}; const p0 = parseScoreString(g[`${p}_${i}`]); const t = g[`${p}_${i}_response`];
      if (p0) { resp.score = p0.score; resp.nr = p0.nr; if (p0.tag && !p0.nr) resp.tag = p0.tag; }
      if (t) resp.text = t;
      if (Object.keys(resp).length) S.responses[`${p}${i}`] = resp;
    }
    for (const f of CS_FEATURES) { const v = g[`cs_${f}`]; if (v !== "") S.cs[f] = Number(v); }
    for (const k of (g.cs_not_possible || "").split(";").filter(Boolean)) S.csNotPossible[k] = true;
    if (g.ms_dysarthria !== "") S.ms.dysarthria = Number(g.ms_dysarthria);
    if (g.ms_apraxia_of_speech !== "") S.ms.apraxia = Number(g.ms_apraxia_of_speech);
    for (let i = 0; i < 5; i++) { const v = g[`ms_task_${i + 1}_note`]; if (v) S.msNotes[`t${i}`] = { text: v }; }
    try { S.log = JSON.parse(g.Log || "[]"); } catch { S.log = []; }
    out.push(S);
  }
  return out;
}
