const assert = require("node:assert/strict");
const test = require("node:test");
const { atTime, matchEvidence } = require("../dist/player.js");

test("the price-only opening and unfinished treatment claim stay quiet", () => {
  assert.equal(atTime(3).caption.english, "Hello. This jar of cream is 99 baht today.");
  assert.equal(atTime(3).result, null);
  assert.equal(atTime(10.78).result, null);
  assert.equal(atTime(10.79).result, "warning");
});

test("a product switch clears the prior finding even when seeking backward", () => {
  for (const [time, expected] of [
    [15.99, "warning"], [16, null], [25.48, null], [25.49, "match"],
    [31, null], [41.83, null], [41.84, "unknown"], [46, null],
    [31.1, null], [12, "warning"], [16.1, null], [0, null]
  ]) assert.equal(atTime(time).result, expected, "at " + time + " seconds");
});

test("a registration check only confirms the matching label detail", () => {
  const label = {name: "SARA", registration: "1A 821/43"};
  const detail = {claim: "label-detail", ingredient: "paracetamol", strengthMg: 500};
  assert.equal(matchEvidence(label, detail), "match");
  assert.equal(matchEvidence({...label, registration: "other"}, detail), "uncovered");
  assert.equal(matchEvidence(label, {...detail, strengthMg: 50}), "uncovered");
  assert.equal(matchEvidence(label, {...detail, claim: "treats-joint-disease"}), "uncovered");
});

test("the official warning requires both the identity and the applicable claim", () => {
  const treatment = {claim: "treats-joint-disease"};
  assert.equal(matchEvidence({name: "Planty Life"}, treatment), "warning");
  assert.equal(matchEvidence({name: "Other cream"}, treatment), "uncovered");
  assert.equal(matchEvidence({name: null}, treatment), "unknown");
  assert.equal(matchEvidence({name: "Planty Life"}, {claim: null}), null);
});
