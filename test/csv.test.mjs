import test from "node:test";
import assert from "node:assert/strict";
import { toCSV, sessionsFromCSV, parseCSV } from "../src/csv.js";
import { computeSummary } from "../src/scoring.js";

function fullSession() {
  const responses = {};
  const add = (p, n) => { for (let i = 1; i <= n; i++) responses[`${p}${i}`] = { score: (i % 4) + (i % 4 === 2 ? 0 : 0), nr: false, text: `resp "${p}${i}", with comma\nand newline ʃɪ`, tag: i % 3 ? "p" : "" }; };
  add("swc", 8); add("sc", 12); add("pn", 6); add("rep", 6); add("read", 6);
  responses.swc2 = { score: 0, nr: true, text: "" };
  responses.pn3 = { score: 4, text: "plain" };
  return {
    id: "abc-123", createdAt: "2026-11-23T12:00:00.000Z", updatedAt: "2026-11-23T12:30:00.000Z", status: "complete",
    participant: "P,01", examiner: 'Dr "Q"', location: "Room 5", date: "2026-11-23", time: "12:00", form: 2, sessionNo: 3, scoredBy: "JL",
    skipLoc: false, skipped: { ms: true },
    loc: { loc1: { score: 4 }, loc2: { score: 3, note: "slow\nto rouse" }, loc3: { score: 2 }, loc4: { score: 4 }, loc5: { score: 4 }, loc6: { score: 3 }, loc7: { score: 4 }, loc8: { score: 4 } },
    orient: { loc3: ["yes", "no", "NR"] },
    responses,
    cs: { phrase_length: 3, speech_rate: 2, agrammatism: 4, paragrammatism: 4, anomia: 3, empty_speech: 4, semantic_paraphasias: 4, phonemic_paraphasias: 3, self_correction: 2, overall: 3 },
    csNotPossible: { muttering: true },
    csInfo: { topic: "your first job", sample: "I worked, uh,\n\"there\"", pic1: "boy push", pic2: "" },
    ms: { dysarthria: 3, apraxia: 4 }, msNotes: { t1: { text: "held 12 s" } },
    notes: "Tired; =SUM(1,2)", log: [{ t: "2026-11-23T12:00:00.000Z", a: "created" }],
    scoringVersion: "1.0.0", appVersion: "0.1.0",
  };
}

test("CSV round-trips a full session without losing anything", () => {
  const S = fullSession();
  const back = sessionsFromCSV(toCSV([S]));
  assert.equal(back.length, 1);
  const B = back[0];
  // normalise the little the format deliberately drops (empty tags / empty loc objects)
  for (const k of Object.keys(S.responses)) {
    const a = S.responses[k], b = B.responses[k];
    assert.equal(b.score, a.score, k);
    assert.equal(!!b.nr, !!a.nr, k);
    assert.equal(b.text || "", a.text || "", k);
    if (!a.nr) assert.equal(b.tag || "", a.tag || "", k);
  }
  for (const k of ["id", "participant", "examiner", "location", "date", "time", "form", "sessionNo", "scoredBy", "status", "notes", "createdAt", "updatedAt", "skipLoc"]) assert.deepEqual(B[k], S[k], k);
  assert.deepEqual(B.skipped, S.skipped);
  assert.deepEqual(B.cs, S.cs);
  assert.deepEqual(B.csNotPossible, S.csNotPossible);
  assert.deepEqual(B.csInfo, S.csInfo);
  assert.deepEqual(B.ms, S.ms);
  assert.deepEqual(B.msNotes, S.msNotes);
  assert.deepEqual(B.log, S.log);
  assert.deepEqual(B.orient.loc3, S.orient.loc3);
  assert.equal(B.loc.loc2.note, "slow\nto rouse");
  assert.deepEqual(computeSummary(B).measures, computeSummary(S).measures);
});

test("exports several sessions and re-imports them all", () => {
  const a = fullSession(); const b = { ...fullSession(), id: "zzz-9", participant: "P02" };
  const back = sessionsFromCSV(toCSV([a, b]));
  assert.deepEqual(back.map((s) => s.id), ["abc-123", "zzz-9"]);
});

test("handles CRLF, BOM and quoted newlines in the parser", () => {
  assert.deepEqual(parseCSV('﻿a,b\r\n"x\r\ny","q""r"\r\n'), [["a", "b"], ["x\r\ny", 'q"r']]);
});

test("rejects a CSV that did not come from this app", () => {
  assert.throws(() => sessionsFromCSV("Group,PID,Age\nCh+A,120,72\n"), /not exported from this app/);
  assert.throws(() => sessionsFromCSV(""), /empty/);
});
