import type {
  QuizTier,
  SiteField,
} from "../../../../packages/shared/src/schemas/sites.ts";
import {
  captureMergeValues,
  fillCaptureParts,
  scoreCaptureJourney,
  type CaptureTextPart,
} from "../../../../packages/shared/src/sites-capture-journey.ts";
import type { CaptureCopy } from "./capture-copy.ts";

export type CaptureRuntimeField = Pick<
  SiteField,
  "id" | "type" | "label" | "required" | "hidden" | "validation" | "queryKey"
> & {
  /** CRM target this answer fills (`contact.email`); feeds merge tokens only. */
  crm: string | null;
};

export type CaptureRuntimeConfig = {
  rootId: string;
  token: string | null;
  kind: "forms" | "surveys" | "quizzes";
  path: number[];
  slides: { id: string; fieldIds: string[] }[];
  slideFieldIds: string[][];
  fields: CaptureRuntimeField[];
  /** Tier labels and ranges for scoring. Messages travel in `tierMessages`. */
  tiers: QuizTier[];
  /** Per tier: the message as text and pending merge tokens. */
  tierMessages: CaptureTextPart[][];
  /** The final slide's message as text and pending merge tokens. */
  finalMessage: CaptureTextPart[];
  copy: CaptureCopy;
};

export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/&/g, "\\u0026")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(new RegExp("\\u2028", "g"), "\\u2028")
    .replace(new RegExp("\\u2029", "g"), "\\u2029");
}

/**
 * The published page runs outside React. It uses the shared scorer and shared
 * jump path; owner text only ever reaches the DOM through textContent, and
 * server error text is never shown (only the fixed copy strings are).
 *
 * Behavior worth knowing: the form is `novalidate` and validated per slide so
 * a required field on a later or skipped slide never blocks submitting; Enter
 * on a non-final slide advances instead of submitting; each error is shown
 * next to its field, the first invalid control takes focus, and focus moves
 * to the new slide heading or the result heading.
 */
export function captureRuntimeScript(config: CaptureRuntimeConfig): string {
  return String.raw`(function () {
  "use strict";
  var config = ${jsonForScript(config)};
  var scoreCaptureJourney = ${scoreCaptureJourney.toString()};
  var fillCaptureParts = ${fillCaptureParts.toString()};
  var captureMergeValues = ${captureMergeValues.toString()};
  var root = document.getElementById(config.rootId);
  if (!root) return;
  var form = root.querySelector('.sc-form');
  var slideNodes = root.querySelectorAll('.sc-slide');
  var progress = root.querySelector('.sc-progress');
  var progressText = root.querySelector('.sc-progress-text');
  var progressBar = root.querySelector('.sc-bar span');
  var statusNode = root.querySelector('.sc-status');
  var alertNode = root.querySelector('.sc-alert');
  var resultNode = root.querySelector('.sc-result');
  var backButton = root.querySelector('.sc-back');
  var nextButton = root.querySelector('.sc-next');
  var submitButton = root.querySelector('.sc-submit');
  if (!form || !progress || !progressText || !statusNode || !alertNode || !resultNode || !backButton || !nextButton || !submitButton || !config.path.length) return;
  var position = 0;
  var submitted = false;
  var sending = false;
  var fieldById = {};
  for (var f = 0; f < config.fields.length; f += 1) {
    fieldById[config.fields[f].id] = config.fields[f];
  }

  function controlOf(field) { return document.getElementById(config.rootId + '-c-' + field.id); }
  function errorOf(field) { return document.getElementById(config.rootId + '-c-' + field.id + '-err'); }
  function currentIndex() { return config.path[position]; }
  function setStatus(message) { statusNode.textContent = message || ''; }
  function setAlert(message) { alertNode.textContent = message || ''; }

  function setFieldError(field, message) {
    var control = controlOf(field);
    var node = errorOf(field);
    if (!control || !node) return;
    if (message) {
      node.textContent = message;
      node.hidden = false;
      control.setAttribute('aria-invalid', 'true');
    } else {
      node.textContent = '';
      node.hidden = true;
      control.removeAttribute('aria-invalid');
    }
  }

  function focusSlideHeading() {
    var node = slideNodes[currentIndex()];
    var heading = node && node.querySelector('h2');
    if (heading) heading.focus();
    if (root.scrollIntoView) root.scrollIntoView({ block: 'nearest' });
  }

  function show(moveFocus) {
    var index = currentIndex();
    var last = config.path.length - 1;
    for (var i = 0; i < slideNodes.length; i += 1) {
      slideNodes[i].hidden = i !== index;
    }
    progress.hidden = config.path.length < 2 || submitted;
    progressText.textContent = config.copy.step
      .replace('{current}', String(position + 1))
      .replace('{total}', String(config.path.length));
    if (progressBar) {
      progressBar.style.transform = 'scaleX(' + (position + 1) / config.path.length + ')';
    }
    backButton.hidden = position === 0 || submitted;
    nextButton.hidden = position >= last || submitted;
    submitButton.hidden = position < last || submitted;
    setStatus('');
    setAlert('');
    if (moveFocus) focusSlideHeading();
  }

  function prefill() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (error) { return; }
    for (var i = 0; i < config.fields.length; i += 1) {
      var field = config.fields[i];
      if (!field.queryKey || field.type === 'checkbox') continue;
      var value = params.get(field.queryKey);
      var control = controlOf(field) || form.elements.namedItem(field.id);
      if (value === null || !control || control.tagName === 'RADIONODELIST') continue;
      control.value = value.slice(0, 1000);
    }
  }

  function collectAnswers() {
    var data = {};
    var controls = form.querySelectorAll('[name]:not([data-hp])');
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

  function problemFor(field, control) {
    var value = control.type === 'checkbox'
      ? (control.checked ? 'true' : '')
      : String(control.value || '').trim();
    if (!value) return field.required ? config.copy.required : null;
    if (field.type === 'checkbox') return null;
    if (field.type === 'email' || field.validation === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return config.copy.invalidEmail;
    }
    if (field.type === 'phone' || field.validation === 'phone') {
      if (!/^\+?[\d(). -]+$/.test(value) || value.replace(/\D/g, '').length < 3) {
        return config.copy.invalidPhone;
      }
    }
    if (field.type === 'number' && !isFinite(Number(value))) return config.copy.invalidNumber;
    if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return config.copy.invalidDate;
    return null;
  }

  /** Marks every problem on the slide and focuses the first one. */
  function validateSlide() {
    var ids = config.slideFieldIds[currentIndex()] || [];
    var first = null;
    for (var i = 0; i < ids.length; i += 1) {
      var field = fieldById[ids[i]];
      if (!field || field.hidden) continue;
      var control = controlOf(field);
      if (!control) continue;
      var problem = problemFor(field, control);
      setFieldError(field, problem);
      if (problem && !first) first = control;
    }
    if (first) {
      setAlert(config.copy.fixErrors);
      first.focus();
      return false;
    }
    setAlert('');
    return true;
  }

  /** Merge tokens read only this submitter's own mapped answers. */
  function mergeValues(data) {
    var mapped = [];
    for (var m = 0; m < config.fields.length; m += 1) {
      mapped.push({ id: config.fields[m].id, crm: config.fields[m].crm });
    }
    return captureMergeValues(data, mapped, null);
  }

  function tierMessageFor(label, values) {
    if (!label) return '';
    for (var t = 0; t < config.tiers.length; t += 1) {
      if (config.tiers[t].label === label) {
        return fillCaptureParts(config.tierMessages[t] || [], values);
      }
    }
    return '';
  }

  function addLine(tag, text) {
    var node = document.createElement(tag);
    node.textContent = text;
    resultNode.appendChild(node);
    return node;
  }

  function showResult(message, score, label, tierMessage) {
    submitted = true;
    resultNode.hidden = false;
    resultNode.replaceChildren();
    form.hidden = true;
    progress.hidden = true;
    setStatus('');
    setAlert('');
    var heading = addLine('h2', config.copy.confirmationTitle);
    heading.tabIndex = -1;
    if (message && message !== config.copy.confirmationTitle) addLine('p', message);
    if (config.kind === 'quizzes' && config.tiers.length) {
      if (label) addLine('p', config.copy.tier.replace('{label}', label));
      if (tierMessage) addLine('p', tierMessage);
      if (typeof score === 'number') {
        addLine('p', config.copy.score.replace('{score}', String(score)));
      }
    }
    if (!config.token) addLine('p', config.copy.previewNote);
    heading.focus();
  }

  function goNext() {
    if (!validateSlide()) return;
    if (position < config.path.length - 1) {
      position += 1;
      show(true);
    }
  }

  async function send() {
    if (!validateSlide()) return;
    var honeypot = form.querySelector('[data-hp]');
    var data = collectAnswers();
    var values = mergeValues(data);
    var localMessage = fillCaptureParts(config.finalMessage, values);
    if (honeypot && honeypot.value) {
      showResult(localMessage, null, null, '');
      return;
    }
    if (!config.token) {
      var scored = scoreCaptureJourney(data, config.fields, config.tiers);
      showResult(localMessage, scored.score, scored.label, tierMessageFor(scored.label, values));
      return;
    }
    sending = true;
    submitButton.disabled = true;
    form.setAttribute('aria-busy', 'true');
    setAlert('');
    setStatus(config.copy.sending);
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 20000) : 0;
    try {
      var response = await fetch('/api/v1/public/sites/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: config.token, data: data }),
        signal: controller ? controller.signal : undefined
      });
      var payload = null;
      try { payload = await response.json(); } catch (error) { payload = null; }
      if (!response.ok) {
        throw new Error(response.status === 429 ? config.copy.rateLimited : config.copy.error);
      }
      var label = payload && typeof payload.resultLabel === 'string' ? payload.resultLabel : null;
      var tierMessage = tierMessageFor(label, values);
      // The server resolves the message against the workspace and the
      // validated answers; the local text is the same message if it is absent.
      var message = payload && typeof payload.message === 'string' && payload.message ? payload.message : localMessage;
      showResult(message, payload && typeof payload.score === 'number' ? payload.score : null, label, tierMessage);
    } catch (error) {
      var known = error && (error.message === config.copy.rateLimited || error.message === config.copy.error);
      setStatus('');
      setAlert(known ? error.message : config.copy.error);
    } finally {
      clearTimeout(timer);
      sending = false;
      submitButton.disabled = false;
      form.removeAttribute('aria-busy');
    }
  }

  nextButton.addEventListener('click', goNext);

  backButton.addEventListener('click', function () {
    if (submitted || sending || position === 0) return;
    position -= 1;
    show(true);
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (submitted || sending) return;
    // Enter inside a field on an earlier slide must advance, not submit.
    if (position < config.path.length - 1) { goNext(); return; }
    send();
  });

  function clearOnEdit(event) {
    var target = event.target;
    var id = target && target.getAttribute && target.getAttribute('data-fid');
    if (!id || !fieldById[id]) return;
    if (target.getAttribute('aria-invalid') === 'true') setFieldError(fieldById[id], null);
  }
  form.addEventListener('input', clearOnEdit);
  form.addEventListener('change', clearOnEdit);

  prefill();
  show(false);
})();`;
}
