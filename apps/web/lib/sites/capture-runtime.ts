import type {
  QuizTier,
  SiteField,
} from "../../../../packages/shared/src/schemas/sites.ts";
import { scoreCaptureJourney } from "../../../../packages/shared/src/sites-capture-journey.ts";
import type { CaptureCopy } from "./capture-copy.ts";

export type CaptureRuntimeField = Pick<
  SiteField,
  "id" | "type" | "label" | "required" | "hidden" | "validation" | "queryKey"
>;

export type CaptureRuntimeConfig = {
  rootId: string;
  token: string | null;
  kind: "forms" | "surveys" | "quizzes";
  path: number[];
  slides: { id: string; fieldIds: string[] }[];
  slideFieldIds: string[][];
  fields: CaptureRuntimeField[];
  tiers: QuizTier[];
  finalMessage: string;
  copy: CaptureCopy;
};

function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/&/g, "\\u0026")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * The published page runs outside React. It uses the shared scorer and shared
 * jump path; owner text only ever reaches the DOM through textContent.
 */
export function captureRuntimeScript(config: CaptureRuntimeConfig): string {
  const submitScript = config.token
    ? `submitButton.disabled = true;
      setStatus(config.copy.sending);
      var data = collectAnswers();
      try {
        var response = await fetch('/api/v1/public/sites/submit', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: config.token, data: data })
        });
        var payload = await response.json();
        if (!response.ok) throw new Error((payload && payload.message) || config.copy.error);
        var label = payload && payload.resultLabel ? payload.resultLabel : null;
        var tierMessage = '';
        for (var t = 0; t < config.tiers.length; t += 1) {
          if (config.tiers[t].label === label) tierMessage = config.tiers[t].message;
        }
        showResult((payload && payload.message) || config.finalMessage,
          typeof payload.score === 'number' ? payload.score : null, label, tierMessage);
      } catch (error) {
        setStatus((error && error.message) || config.copy.error);
      } finally {
        submitButton.disabled = false;
      }`
    : `var data = collectAnswers();
      var scored = scoreCaptureJourney(data, config.fields, config.tiers);
      showResult(config.finalMessage, scored.score, scored.label, scored.message);`;

  return `(function () {
  "use strict";
  var config = ${jsonForScript(config)};
  var scoreCaptureJourney = ${scoreCaptureJourney.toString()};
  var root = document.getElementById(config.rootId);
  if (!root) return;
  var form = root.querySelector('.sc-form');
  var slideNodes = root.querySelectorAll('.sc-slide');
  var progress = root.querySelector('.sc-progress');
  var statusNode = root.querySelector('.sc-status');
  var resultNode = root.querySelector('.sc-result');
  var backButton = root.querySelector('.sc-back');
  var nextButton = root.querySelector('.sc-next');
  var submitButton = root.querySelector('.sc-submit');
  if (!form || !progress || !statusNode || !resultNode || !backButton || !nextButton || !submitButton || !config.path.length) return;
  var position = 0;
  var submitted = false;
  var fieldById = {};
  for (var f = 0; f < config.fields.length; f += 1) {
    fieldById[config.fields[f].id] = config.fields[f];
  }

  function currentIndex() { return config.path[position]; }

  function setStatus(message) { statusNode.textContent = message || ''; }

  function show() {
    var index = currentIndex();
    for (var i = 0; i < slideNodes.length; i += 1) {
      slideNodes[i].hidden = i !== index;
    }
    progress.textContent = config.copy.step
      .replace('{current}', String(position + 1))
      .replace('{total}', String(config.path.length));
    backButton.hidden = position === 0 || submitted;
    nextButton.hidden = position >= config.path.length - 1 || submitted;
    submitButton.hidden = position < config.path.length - 1 || submitted;
    setStatus('');
  }

  function collectAnswers() {
    var data = {};
    var controls = form.querySelectorAll('[name]');
    for (var i = 0; i < controls.length; i += 1) {
      var control = controls[i];
      var name = control.getAttribute('name') || '';
      if (!name) continue;
      if (control.type === 'checkbox') data[name] = !!control.checked;
      else if (control.type === 'number') {
        var raw = control.value;
        data[name] = raw === '' ? '' : Number(raw);
      } else data[name] = control.value;
    }
    return data;
  }

  function validateSlide() {
    var ids = config.slideFieldIds[currentIndex()] || [];
    for (var i = 0; i < ids.length; i += 1) {
      var field = fieldById[ids[i]];
      if (!field || field.hidden) continue;
      var control = form.elements.namedItem(field.id);
      if (!control) continue;
      var value = control.type === 'checkbox'
        ? (control.checked ? 'true' : '')
        : String(control.value || '').trim();
      if (!value) {
        if (field.required) return config.copy.required + ': ' + field.label;
        continue;
      }
      if (field.type === 'checkbox') continue;
      if (field.type === 'email' || field.validation === 'email') {
        if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) {
          return config.copy.invalidEmail + ': ' + field.label;
        }
      }
      if (field.type === 'phone' || field.validation === 'phone') {
        if (!/^\\+?[\\d(). -]+$/.test(value) || value.replace(/\\D/g, '').length < 3) {
          return config.copy.invalidPhone + ': ' + field.label;
        }
      }
      if (field.type === 'number' && !Number.isFinite(Number(value))) {
        return config.copy.invalidNumber + ': ' + field.label;
      }
      if (field.type === 'date' && !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) {
        return config.copy.invalidDate + ': ' + field.label;
      }
    }
    return null;
  }

  function addLine(tag, text) {
    var node = document.createElement(tag);
    node.textContent = text;
    resultNode.appendChild(node);
  }

  function showResult(message, score, label, tierMessage) {
    submitted = true;
    resultNode.hidden = false;
    resultNode.replaceChildren();
    form.hidden = true;
    progress.hidden = true;
    setStatus('');
    addLine('h2', config.copy.confirmationTitle);
    addLine('p', message || config.finalMessage);
    if (config.kind === 'quizzes' && config.tiers.length) {
      if (label) addLine('p', config.copy.tier.replace('{label}', label));
      if (tierMessage) addLine('p', tierMessage);
      if (typeof score === 'number') {
        addLine('p', config.copy.score.replace('{score}', String(score)));
      }
    }
    if (!config.token) addLine('p', config.copy.previewNote);
  }

  nextButton.addEventListener('click', function () {
    var issue = validateSlide();
    if (issue) { setStatus(issue); return; }
    if (position < config.path.length - 1) {
      position += 1;
      show();
    }
  });

  backButton.addEventListener('click', function () {
    if (submitted || position === 0) return;
    position -= 1;
    show();
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (submitted) return;
    var issue = validateSlide();
    if (issue) { setStatus(issue); return; }
    ${submitScript}
  });

  show();
})();`;
}
