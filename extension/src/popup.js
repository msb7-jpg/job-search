import './popup.css';
import { clipJobToDaemon } from './api.js';
import {
  buildCanonicalLinkedInUrl,
  extractLinkedInJobFromPage,
  extractLinkedInJobId,
  isLinkedInJobsUrl,
} from './linkedin.js';

const elements = {
  form: document.getElementById('clip-form'),
  urlInput: document.getElementById('job-url'),
  textInput: document.getElementById('job-text'),
  charCount: document.getElementById('char-count'),
  htmlLockBadge: document.getElementById('html-lock-badge'),
  unlockEditBtn: document.getElementById('unlock-edit-btn'),
  submitBtn: document.getElementById('submit-btn'),
  submitLabel: document.getElementById('submit-label'),
  statusBox: document.getElementById('status-box'),
  linkedinBanner: document.getElementById('linkedin-banner'),
  linkedinBannerText: document.getElementById('linkedin-banner-text'),
  reextractBtn: document.getElementById('reextract-btn'),
};

let activeTabId = null;
let activeTabUrl = '';
let capturedRawHtml = '';

/**
 * Update the live character counter badge above the job description textarea.
 *
 * @returns {void}
 */
function updateCharCount() {
  elements.charCount.textContent = `${elements.textInput.value.trim().length} chars`;
}

/**
 * Lock or unlock the textarea depending on whether rich HTML formatting is captured.
 *
 * @param {string} rawHtml - Captured HTML markup, or empty string to unlock manual editing.
 * @returns {void}
 */
function setCapturedHtml(rawHtml) {
  capturedRawHtml = rawHtml.trim();
  const isLocked = Boolean(capturedRawHtml);
  elements.textInput.readOnly = isLocked;
  elements.textInput.classList.toggle('bg-zinc-100', isLocked);
  elements.textInput.classList.toggle('text-zinc-600', isLocked);
  elements.textInput.classList.toggle('bg-[#FAFAFA]', !isLocked);
  elements.htmlLockBadge.classList.toggle('hidden', !isLocked);
  elements.unlockEditBtn.classList.toggle('hidden', !isLocked);
}

/**
 * Display a styled success or error status box below the form.
 *
 * @param {'success' | 'error'} variant - Visual tone of the feedback banner.
 * @param {string} title - Primary heading text.
 * @param {string} detail - Secondary detail message.
 * @returns {void}
 */
function renderStatus(variant, title, detail) {
  elements.statusBox.className =
    variant === 'success'
      ? 'rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-950'
      : 'rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900';

  elements.statusBox.replaceChildren();
  const heading = document.createElement('p');
  heading.className = 'font-semibold';
  heading.textContent = title;
  const body = document.createElement('p');
  body.className = 'mt-0.5 text-[11px] opacity-90';
  body.textContent = detail;
  elements.statusBox.append(heading, body);
}

/**
 * Toggle the submit button loading state.
 *
 * @param {boolean} isLoading - Whether a clip request is in flight.
 * @returns {void}
 */
function setSubmitting(isLoading) {
  elements.submitBtn.disabled = isLoading;
  elements.submitLabel.textContent = isLoading ? 'Parsing & clipping...' : 'Clip to Inbox';
}

/**
 * Execute the self-contained LinkedIn DOM extractor in the active tab.
 *
 * @param {number | null} tabId - Active browser tab ID.
 * @returns {Promise<object | null>} Extracted job payload or null when unavailable.
 */
async function runLinkedInExtractor(tabId) {
  if (tabId === null || !chrome.scripting?.executeScript) {
    return null;
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: extractLinkedInJobFromPage,
    });
    const candidates = (results || []).map(frame => frame?.result).filter(Boolean);
    candidates.sort((left, right) => (right.rawText?.length ?? 0) - (left.rawText?.length ?? 0));
    return candidates[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Show the LinkedIn status banner and apply extracted fields to the form.
 *
 * @param {string | null} resolvedJobId - Canonical LinkedIn job ID if found.
 * @param {string} rawText - Extracted job text from DOM.
 * @param {string} descriptionHtml - Extracted HTML markup from DOM.
 * @returns {void}
 */
function applyLinkedInExtraction(resolvedJobId, rawText, descriptionHtml) {
  if (resolvedJobId) {
    elements.urlInput.value = buildCanonicalLinkedInUrl(resolvedJobId);
  }
  elements.linkedinBanner.classList.remove('hidden');
  elements.linkedinBanner.classList.add('flex');

  const prefix = resolvedJobId ? `LinkedIn job #${resolvedJobId}` : 'LinkedIn job';
  if (rawText) {
    elements.textInput.value = rawText;
    setCapturedHtml(descriptionHtml);
    updateCharCount();
    elements.linkedinBannerText.textContent = `${prefix} auto-filled`;
    return;
  }
  setCapturedHtml('');
  elements.linkedinBannerText.textContent = `${prefix} detected — paste description`;
}

/**
 * Run the LinkedIn DOM extractor in the active tab and populate the popup form.
 *
 * @returns {Promise<void>}
 */
async function populateFromLinkedInTab() {
  const urlJobId = extractLinkedInJobId(activeTabUrl);
  const extracted = await runLinkedInExtractor(activeTabId);
  const resolvedJobId = urlJobId || extracted?.jobId || null;
  applyLinkedInExtraction(resolvedJobId, extracted?.rawText ?? '', extracted?.descriptionHtml ?? '');
}

/**
 * Initialize popup state from the active browser tab.
 *
 * @returns {Promise<void>}
 */
async function initPopup() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const currentTab = tabs?.[0];
  activeTabId = currentTab?.id ?? null;
  activeTabUrl = currentTab?.url ?? '';

  if (isLinkedInJobsUrl(activeTabUrl)) {
    await populateFromLinkedInTab();
    return;
  }
  if (activeTabUrl.startsWith('http://') || activeTabUrl.startsWith('https://')) {
    elements.urlInput.value = activeTabUrl;
  }
  setCapturedHtml('');
  updateCharCount();
}

/**
 * Handle rich HTML capture when the user pastes directly into the textarea.
 *
 * @param {ClipboardEvent} event - Paste event on the description textarea.
 * @returns {void}
 */
function handlePaste(event) {
  const pastedHtml = event.clipboardData?.getData('text/html')?.trim() || '';
  if (pastedHtml) {
    setCapturedHtml(pastedHtml);
  }
}

/**
 * Handle clip form submission to the local FastAPI daemon.
 *
 * @param {SubmitEvent} event - Form submit event.
 * @returns {Promise<void>}
 */
async function handleSubmit(event) {
  event.preventDefault();
  const rawText = elements.textInput.value.trim();
  if (rawText.length < 20) {
    renderStatus('error', 'Description too short', 'Paste at least 20 characters of the job posting.');
    return;
  }

  setSubmitting(true);
  try {
    const result = await clipJobToDaemon({
      url: elements.urlInput.value,
      rawText,
      rawHtml: capturedRawHtml,
    });
    const actionLabel = result.created ? 'Added to Inbox' : 'Updated existing job';
    renderStatus(
      'success',
      `${actionLabel}: ${result.title}`,
      `${result.company} · ${result.work_model} · #${result.job_id}`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error while clipping job.';
    renderStatus('error', 'Failed to clip job', message);
  } finally {
    setSubmitting(false);
  }
}

elements.textInput.addEventListener('input', updateCharCount);
elements.textInput.addEventListener('paste', handlePaste);
elements.unlockEditBtn.addEventListener('click', () => {
  setCapturedHtml('');
  elements.textInput.focus();
});
elements.reextractBtn.addEventListener('click', () => {
  void initPopup();
});
elements.form.addEventListener('submit', event => {
  void handleSubmit(event);
});

void initPopup();
