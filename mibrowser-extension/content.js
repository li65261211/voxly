// Voxly content script — Xiaomi Browser build.
// Selection bubble + rewrite panel. All network work goes through the
// background service worker; this script only touches the page DOM.
//
// Differences from the desktop build (per the Mi Browser skill):
// - No right-click menu, no keyboard shortcut: the bubble is the entry point.
// - No My Voice tone: anonymous API calls reject it (needs a trained profile).
// - Quota comes from the server (5/day anonymous), not a local counter.
// - Panel layout follows container width (>=600px side panel, else bottom sheet).

(function () {
  'use strict'

  if (window.__voxlyLoaded) return
  window.__voxlyLoaded = true

  const PANEL_ID = 'voxly-panel'
  const FLOAT_ID = 'voxly-float-btn'

  // Anonymous API rejects my_voice — keep only the five generic tones.
  const TONES = [
    { id: 'professional', label: '专业', icon: '💼' },
    { id: 'casual', label: '口语', icon: '😊' },
    { id: 'academic', label: '学术', icon: '📚' },
    { id: 'persuasive', label: '说服', icon: '🎯' },
    { id: 'concise', label: '简洁', icon: '✂️' },
  ]

  let activeTone = 'professional'
  let currentText = ''
  let currentRange = null // Range captured when the text was selected
  let currentField = null // { el, start, end } when the selection is in an input/textarea
  let trialLeft = null // server-side anonymous balance for today
  let panel = null
  let floatBtn = null

  // ------------------------------------------------------------- selection capture
  // Capture both *what* was selected and *where* it lives. "Replace in page"
  // runs long after the browser has cleared the selection (our panel takes
  // focus), so the range/field must be remembered up front. Input and textarea
  // selections never appear in window.getSelection(), hence the activeElement
  // branch.
  function readSelection() {
    const el = document.activeElement
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const start = el.selectionStart
      const end = el.selectionEnd
      if (start !== null && end !== null && end > start) {
        return { text: el.value.slice(start, end), range: null, field: { el, start, end } }
      }
    }

    const selection = window.getSelection()
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0)
      if (range.toString().trim()) {
        return { text: range.toString(), range: range.cloneRange(), field: null }
      }
    }
    return null
  }

  // Input/textarea selections have no DOM range — anchor the bubble near the field.
  function captureRect() {
    if (currentField) {
      const rect = currentField.el.getBoundingClientRect()
      return { left: rect.left, top: rect.top, width: rect.width }
    }
    return currentRange.getBoundingClientRect()
  }

  // ------------------------------------------------------------ selection bubble
  // Touch long-press selection fires selectionchange, not mouseup — listen to both.
  document.addEventListener('mouseup', debounce(onSelectionChange, 200))
  document.addEventListener('selectionchange', debounce(onSelectionChange, 300))

  function onSelectionChange() {
    const captured = readSelection()
    if (!captured || captured.text.trim().length < 3) {
      removeFloatBtn()
      return
    }
    // Don't pop the bubble while the user is interacting with our own panel.
    if (panel && panel.contains(document.activeElement)) return

    currentText = captured.text
    currentRange = captured.range
    currentField = captured.field
    showFloatBtn(captureRect(), captured.text)
  }

  function showFloatBtn(rect, text) {
    removeFloatBtn()
    floatBtn = document.createElement('button')
    floatBtn.id = FLOAT_ID
    floatBtn.title = '用 Voxly 改写'
    floatBtn.textContent = '✏️'

    Object.assign(floatBtn.style, {
      position: 'fixed',
      left: `${Math.max(8, rect.left + rect.width / 2 - 20)}px`,
      top: `${Math.max(8, rect.top - 48)}px`,
      width: '40px',
      height: '40px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '18px',
      background: '#5e6ad2',
      color: '#fff',
      border: 'none',
      borderRadius: '12px',
      cursor: 'pointer',
      boxShadow: '0 4px 14px rgba(94,106,210,0.45)',
      zIndex: '2147483647',
    })

    floatBtn.addEventListener('click', () => {
      currentText = text
      openPanel()
    })

    document.body.appendChild(floatBtn)
    setTimeout(removeFloatBtn, 8000)
  }

  function removeFloatBtn() {
    floatBtn?.remove()
    floatBtn = null
  }

  // ----------------------------------------------------------------------- panel
  // Layout follows the container, not the device type (skill §0): narrow
  // screens get a bottom sheet, wide screens a side panel.
  function isWide() {
    const pageWidth = document.documentElement.clientWidth || window.innerWidth
    return pageWidth >= 600
  }

  function openPanel() {
    removeFloatBtn()
    panel?.remove()

    panel = document.createElement('div')
    panel.id = PANEL_ID
    panel.dataset.layout = isWide() ? 'wide' : 'compact'
    panel.innerHTML = renderPanel()
    document.body.appendChild(panel)

    panel.addEventListener('click', onPanelClick)
    refreshTrial()
  }

  function renderPanel() {
    const toneButtons = TONES.map(
      (t) => `
      <button class="voxly-tone" data-tone="${t.id}"
        style="${toneStyle(t.id === activeTone)}">${t.icon} ${t.label}</button>`
    ).join('')

    return `
      <button class="voxly-close" aria-label="Close">×</button>
      <div class="voxly-head">
        <span class="voxly-brand">voxly</span>
        <span class="voxly-limit"></span>
      </div>

      <div class="voxly-section">
        <div class="voxly-label">原文</div>
        <div class="voxly-original">${escapeHtml(currentText)}</div>
      </div>

      <div class="voxly-section">
        <div class="voxly-label">语气</div>
        <div class="voxly-tones">${toneButtons}</div>
      </div>

      <button class="voxly-go">改写</button>

      <div class="voxly-result" hidden>
        <div class="voxly-label">改写结果</div>
        <p class="voxly-output"></p>
        <div class="voxly-result-actions">
          <button class="voxly-copy">复制</button>
          <button class="voxly-replace">替换到页面</button>
        </div>
      </div>

      <div class="voxly-error" hidden></div>
    `
  }

  function toneStyle(active) {
    return active
      ? 'background:rgba(94,106,210,0.16);border-color:#5e6ad2;color:#828fff;'
      : 'background:rgba(255,255,255,0.03);border-color:rgba(255,255,255,0.08);color:#8a8f98;'
  }

  async function onPanelClick(event) {
    const target = event.target

    if (target.classList.contains('voxly-close')) {
      closePanel()
      return
    }

    if (target.classList.contains('voxly-tone')) {
      activeTone = target.dataset.tone
      panel.querySelectorAll('.voxly-tone').forEach((btn) => {
        btn.style.cssText = toneStyle(btn.dataset.tone === activeTone)
      })
      return
    }

    if (target.classList.contains('voxly-go')) {
      await runRewrite()
      return
    }

    if (target.classList.contains('voxly-copy')) {
      const text = panel.querySelector('.voxly-output').textContent
      if (await copyText(text)) flash(target, '已复制')
      else showError('复制失败，请手动选中文字复制。')
      return
    }

    if (target.classList.contains('voxly-replace')) {
      replaceSelection(panel.querySelector('.voxly-output').textContent)
    }
  }

  async function runRewrite() {
    const goBtn = panel.querySelector('.voxly-go')
    const result = panel.querySelector('.voxly-result')
    const output = panel.querySelector('.voxly-output')
    const errorBox = panel.querySelector('.voxly-error')

    goBtn.disabled = true
    goBtn.textContent = '改写中…'
    errorBox.hidden = true
    result.hidden = true

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'REWRITE_REQUEST',
        payload: { text: currentText, tone: activeTone },
      })

      if (!response?.ok) throw new Error(response?.error ?? '改写失败')

      output.textContent = response.data.rewritten
      result.hidden = false
      if (typeof response.data.trialLeft === 'number') {
        trialLeft = response.data.trialLeft
        renderLimit()
      }
    } catch (err) {
      showError(err.message)
    } finally {
      goBtn.disabled = false
      goBtn.textContent = '改写'
    }
  }

  function showError(message) {
    const errorBox = panel.querySelector('.voxly-error')
    errorBox.textContent = message
    errorBox.hidden = false
  }

  async function refreshTrial() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'GET_TRIAL' })
      if (res?.ok && typeof res.data.trialLeft === 'number') {
        trialLeft = res.data.trialLeft
      }
    } catch {
      // Quota display is best-effort — the rewrite call itself reports it.
    }
    renderLimit()
  }

  function renderLimit() {
    const el = panel?.querySelector('.voxly-limit')
    if (!el) return
    el.textContent =
      trialLeft === null ? '每天免费 5 次' : `今日剩余 ${trialLeft}/5 次`
  }

  function replaceSelection(replacement) {
    // The live selection is usually long gone by now — the panel took focus —
    // so work from the range/field captured when the text was selected.
    if (currentField && currentField.el.isConnected) {
      const { el, start, end } = currentField
      el.focus()
      el.value = el.value.slice(0, start) + replacement + el.value.slice(end)
      const caret = start + replacement.length
      el.setSelectionRange(caret, caret)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      closePanel()
      return
    }

    if (currentRange && rangeIsAttached(currentRange)) {
      currentRange.deleteContents()
      currentRange.insertNode(document.createTextNode(replacement))
      closePanel()
      return
    }

    showError('原文选区已失效，请直接复制结果。')
  }

  function rangeIsAttached(range) {
    // A range whose endpoints were removed from the document can't be edited.
    return range.startContainer.isConnected && range.endContainer.isConnected
  }

  function closePanel() {
    currentRange = null
    currentField = null
    panel?.remove()
    panel = null
  }

  // -------------------------------------------------------------------- helpers
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // The Clipboard API can reject when the page lacks focus — fall back.
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      let ok = false
      try {
        ok = document.execCommand('copy')
      } catch {
        ok = false
      }
      ta.remove()
      return ok
    }
  }

  function flash(btn, text) {
    const original = btn.textContent
    btn.textContent = text
    setTimeout(() => (btn.textContent = original), 1400)
  }

  function escapeHtml(text) {
    const div = document.createElement('div')
    div.textContent = text
    return div.innerHTML
  }

  function debounce(fn, delay) {
    let timer
    return (...args) => {
      clearTimeout(timer)
      timer = setTimeout(() => fn(...args), delay)
    }
  }

  // ---------------------------------------------------------------- panel styles
  const style = document.createElement('style')
  style.textContent = `
    #${PANEL_ID} {
      position: fixed; z-index: 2147483647;
      background: #0f1011; border: 1px solid rgba(255,255,255,0.08);
      border-radius: 14px; padding: 18px; box-sizing: border-box;
      box-shadow: 0 24px 60px rgba(0,0,0,0.55);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      color: #f7f8f8; animation: voxlyIn 0.18s ease;
    }
    #${PANEL_ID}[data-layout="wide"] {
      right: 20px; top: 50%; transform: translateY(-50%);
      width: 340px; max-height: 84vh; overflow-y: auto;
    }
    #${PANEL_ID}[data-layout="compact"] {
      left: 8px; right: 8px; bottom: 8px;
      max-height: 78vh; overflow-y: auto;
    }
    @keyframes voxlyIn {
      from { opacity: 0; }
      to   { opacity: 1; }
    }
    #${PANEL_ID} * { box-sizing: border-box; }
    #${PANEL_ID} .voxly-close {
      position: absolute; top: 12px; right: 14px; background: none; border: none;
      color: #62666d; font-size: 20px; line-height: 1; cursor: pointer; padding: 2px 6px;
    }
    #${PANEL_ID} .voxly-close:hover { color: #f7f8f8; }
    #${PANEL_ID} .voxly-head {
      display: flex; justify-content: space-between; align-items: baseline;
      margin-bottom: 16px; padding-right: 28px;
    }
    #${PANEL_ID} .voxly-brand { font-size: 15px; font-weight: 600; letter-spacing: -0.3px; }
    #${PANEL_ID} .voxly-brand::first-letter { color: #5e6ad2; }
    #${PANEL_ID} .voxly-limit { font-size: 11px; color: #62666d; }
    #${PANEL_ID} .voxly-section { margin-bottom: 14px; }
    #${PANEL_ID} .voxly-label {
      font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px;
      color: #62666d; margin-bottom: 6px;
    }
    #${PANEL_ID} .voxly-original {
      font-size: 13px; line-height: 1.55; color: #8a8f98;
      background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05);
      border-radius: 8px; padding: 10px; max-height: 90px; overflow-y: auto;
    }
    #${PANEL_ID} .voxly-tones { display: flex; flex-wrap: wrap; gap: 6px; }
    #${PANEL_ID} .voxly-tone {
      padding: 8px 12px; border-radius: 6px; font-size: 13px; cursor: pointer;
      border: 1px solid; font-family: inherit; transition: all 0.15s;
    }
    #${PANEL_ID} .voxly-tone:hover { border-color: rgba(94,106,210,0.5); }
    #${PANEL_ID} .voxly-go {
      width: 100%; padding: 12px; background: #5e6ad2; color: #fff; border: none;
      border-radius: 8px; font-size: 14px; font-weight: 500; cursor: pointer;
      font-family: inherit;
    }
    #${PANEL_ID} .voxly-go:hover:not(:disabled) { background: #828fff; }
    #${PANEL_ID} .voxly-go:disabled { opacity: 0.55; cursor: default; }
    #${PANEL_ID} .voxly-result {
      margin-top: 14px; padding: 12px; border-radius: 10px;
      background: rgba(94,106,210,0.06); border: 1px solid rgba(94,106,210,0.2);
    }
    #${PANEL_ID} .voxly-output { font-size: 13px; line-height: 1.6; margin: 0 0 10px; }
    #${PANEL_ID} .voxly-result-actions { display: flex; gap: 6px; }
    #${PANEL_ID} .voxly-copy, #${PANEL_ID} .voxly-replace {
      flex: 1; padding: 9px; border-radius: 6px; font-size: 13px; cursor: pointer;
      background: rgba(255,255,255,0.04); color: #d0d6e0;
      border: 1px solid rgba(255,255,255,0.08); font-family: inherit;
    }
    #${PANEL_ID} .voxly-copy:hover, #${PANEL_ID} .voxly-replace:hover {
      background: rgba(255,255,255,0.08); color: #f7f8f8;
    }
    #${PANEL_ID} .voxly-error {
      margin-top: 12px; padding: 10px; border-radius: 8px; font-size: 12px;
      background: rgba(255,107,107,0.1); border: 1px solid rgba(255,107,107,0.25);
      color: #ff9d9d;
    }
  `
  document.head.appendChild(style)
})()
