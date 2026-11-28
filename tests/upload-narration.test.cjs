const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../web/upload/narration.js"), "utf8");

function browser() {
  const calls = [];
  const voices = [];
  const synth = {
    getVoices: () => voices,
    speak: utterance => calls.push(utterance),
    cancel: () => calls.push("cancel")
  };
  const window = { speechSynthesis: synth, SpeechSynthesisUtterance: class {
    constructor(text) { this.text = text; }
  } };
  const document = { createElement: () => ({
    setAttribute(key, value) { this[key] = value; },
    addEventListener(name, handler) { this[name] = handler; }
  }) };
  vm.runInNewContext(script, { window, document });
  const video = { pause: () => calls.push("pause") };
  function card(explanation = "อย. กล่าวถึง 500 มก.", locale) {
    const controls = [];
    window.clipNarration.addTo({ append: (...nodes) => controls.push(...nodes) }, explanation, "0–6.5", video, locale);
    return controls;
  }
  return { calls, voices, synth, card, stop: window.clipNarration.stop };
}

test("reading uses only an installed Thai voice, including voices discovered after page load", () => {
  const { calls, voices, card } = browser();
  const [button, notice] = card();
  voices.push({ lang: "th-TH", localService: false }, { lang: "en-GB", localService: true });
  button.click();
  assert.equal(calls.length, 0);
  assert.match(notice.textContent, /เสียงภาษาไทย/);

  const kanya = { name: "Kanya", lang: "th-TH", localService: true };
  voices.push(kanya);
  button.click();
  const [pause, utterance] = calls;
  assert.equal(pause, "pause");
  assert.equal(utterance.voice, kanya);
  assert.equal(utterance.text, "สำนักงานคณะกรรมการอาหารและยา กล่าวถึง ห้าร้อยมิลลิกรัม");
  assert.equal(notice.textContent, "");
  assert.match(button["aria-label"], /หยุดฟัง.*0–6.5/);
  utterance.onend();
  assert.match(button.textContent, /ฟังคำอธิบาย/);
});

test("English narration reads the English finding with an installed English voice", () => {
  const { calls, voices, card } = browser();
  const explanation = "The ingredient and strength match the registry.";
  const [button, notice] = card(explanation, "en");
  assert.equal(button.textContent, "Listen to explanation");
  assert.match(button["aria-label"], /clip segment 0–6.5/);

  voices.push({ lang: "en-US", localService: false }, { lang: "th-TH", localService: true });
  button.click();
  assert.equal(calls.length, 0);
  assert.match(notice.textContent, /No English voice/);

  const english = { lang: "en-GB", localService: true };
  voices.push(english);
  button.click();
  const [pause, utterance] = calls;
  assert.equal(pause, "pause");
  assert.equal(utterance.voice, english);
  assert.equal(utterance.lang, "en-GB");
  assert.equal(utterance.text, explanation);
  assert.equal(notice.textContent, "");
  assert.equal(button.textContent, "Stop reading");
  utterance.onerror();
  assert.equal(button.textContent, "Listen to explanation");
  assert.match(notice.textContent, /Please try again/);
});

test("switching findings stops the first reading and late callbacks cannot stop the new one", () => {
  const { calls, voices, card, stop } = browser();
  voices.push({ lang: "th-TH", localService: true });
  const [first, firstNotice] = card();
  const [second, secondNotice] = card();
  first.click();
  const before = calls.at(-1);
  second.click();
  const after = calls.at(-1);
  before.onerror();
  assert.equal(firstNotice.textContent, "");
  assert.equal(second.textContent, "หยุดฟัง");
  assert.equal(calls.filter(call => call === "cancel").length, 1);
  stop();
  after.onend();
  assert.equal(second.textContent, "ฟังคำอธิบาย");
  assert.equal(secondNotice.textContent, "");
  second.click();
  second.click();
  assert.equal(second.textContent, "ฟังคำอธิบาย");
  assert.equal(calls.filter(call => call === "cancel").length, 3);
});
