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
  let lastEditable = null // last input/textarea/contenteditable the user tapped — the "insert at cursor" target
  let trialLeft = null // server-side anonymous balance for today
  let panel = null
  let floatBtn = null
  let plusBtn = null // "+" next to the pencil: insert the selection as-is at the cursor, no rewrite
  let collectBtn = null // clipboard next to "+": collect this chunk, paste several together later
  let toastTimer = null
  let panelSelectionText = '' // the raw selection the panel was opened from
  let panelShowsClips = false // panel 原文 is the joined collected clips, not just the selection
  let panelClipCount = 0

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

  // Remember the last copied/inserted text so the popup can paste it into
  // the input of ANOTHER tab — the user's draft lives on a web page in a
  // different tab, and a content script can only touch its own page.
  function rememberForPaste(text) {
    if (!text) return
    chrome.storage.local.set({ voxly_clip: { text, savedAt: Date.now() } }).catch(() => {})
  }

  // Collect chunks for a multi-paragraph paste: each selection (or rewrite)
  // is appended to a list in storage; the popup pastes them all at once.
  // Returns the new count, or -1 on failure. Keeps the latest 20.
  async function collectText(text) {
    if (!text) return -1
    try {
      const { voxly_clips = [] } = await chrome.storage.local.get('voxly_clips')
      const clips = Array.isArray(voxly_clips) ? voxly_clips : []
      clips.push({ text, savedAt: Date.now() })
      const kept = clips.slice(-20)
      await chrome.storage.local.set({ voxly_clips: kept })
      return kept.length
    } catch {
      return -1
    }
  }

  // The popup asks the active tab to paste the remembered text at the
  // cursor of whatever the user is writing in on that page.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'VOXLY_PASTE') {
      chrome.storage.local
        .get('voxly_clip')
        .then(({ voxly_clip }) => {
          const text = voxly_clip?.text
          if (!text) {
            sendResponse({ ok: false, reason: 'empty' })
            return
          }
          if (insertAtCursor(text)) {
            showToast('已插入到光标处')
            sendResponse({ ok: true })
          } else {
            showToast('找不到输入框：请先点一下你要写入的输入框，再点粘贴。')
            sendResponse({ ok: false, reason: 'no-target' })
          }
        })
        .catch(() => sendResponse({ ok: false, reason: 'error' }))
      return true // async reply
    }
    if (message?.type === 'VOXLY_PASTE_ALL') {
      chrome.storage.local
        .get('voxly_clips')
        .then(({ voxly_clips }) => {
          const items = (Array.isArray(voxly_clips) ? voxly_clips : [])
            .map((c) => c?.text)
            .filter(Boolean)
          if (!items.length) {
            sendResponse({ ok: false, reason: 'empty' })
            return
          }
          if (insertAtCursor(items.join('\n\n'))) {
            showToast(`已粘贴 ${items.length} 段`)
            sendResponse({ ok: true, count: items.length })
          } else {
            showToast('找不到输入框：请先点一下你要写入的输入框，再点粘贴。')
            sendResponse({ ok: false, reason: 'no-target' })
          }
        })
        .catch(() => sendResponse({ ok: false, reason: 'error' }))
      return true // async reply
    }
    return false
  })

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

  // Remember the editable the user is writing in, so "insert at cursor"
  // knows where to put the rewrite even after the panel stole focus.
  // (Selecting source text elsewhere blurs the draft field, but focusin
  // already recorded it. The panel itself has no editable children.)
  document.addEventListener('focusin', (event) => {
    if (isEditable(event.target)) lastEditable = event.target
  })

  function isEditable(el) {
    return (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLElement && el.isContentEditable)
    )
  }

  function onSelectionChange() {
    const captured = readSelection()
    if (panel) {
      // The panel is open, but the user may have selected NEW text on the
      // page behind it — the panel is a bottom sheet, so page text stays
      // visible and selectable above it. If the selection is genuinely
      // new, retire the stale panel and pop the bubble for it; otherwise
      // the user can never start a second cycle without first tapping ×.
      // Ignore selections inside the panel itself (e.g. the user selecting
      // the rewrite output), empty selections (opening the panel can
      // collapse the page selection), and the tap-on-bubble re-fire of the
      // same selection that v1.0.5 was written to suppress.
      if (!captured) return
      const sel = window.getSelection()
      if (sel && sel.anchorNode && panel.contains(sel.anchorNode)) return
      if (captured.text.trim().length < 3) return
      // Compare against the raw selection the panel opened from, not
      // currentText — the panel may be showing the joined collected clips.
      if (captured.text === panelSelectionText) return
      closePanel()
    }
    if (!captured || captured.text.trim().length < 3) {
      removeFloatBtn()
      return
    }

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

    // "+" beside the pencil: append the selected text as-is to the cursor
    // of the input the user is writing in — no rewrite, no panel.
    plusBtn = document.createElement('button')
    plusBtn.id = `${FLOAT_ID}-plus`
    plusBtn.title = '把选中的原文插入到写作框光标处'
    plusBtn.textContent = '+'

    // Clipboard beside "+": collect this chunk so several paragraphs can
    // be pasted together later from the popup.
    collectBtn = document.createElement('button')
    collectBtn.id = `${FLOAT_ID}-collect`
    collectBtn.title = '收集这段，攒几段一起粘贴'
    collectBtn.textContent = '📋'

    // Sit BELOW the selection: the browser's own selection toolbar (copy /
    // paste / select-all) sits above it, and the bubble used to overlap it.
    // Only fall back to above when there is no room below (selection near
    // the bottom edge of the viewport).
    positionFloatBtn(rect)

    const bubbleStyle = {
      position: 'fixed',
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
    }
    Object.assign(floatBtn.style, bubbleStyle)
    Object.assign(plusBtn.style, { ...bubbleStyle, fontSize: '24px', fontWeight: '700' })
    Object.assign(collectBtn.style, bubbleStyle)

    floatBtn.addEventListener('click', () => {
      currentText = text
      openPanel()
    })

    plusBtn.addEventListener('click', () => {
      if (insertAtCursor(text)) {
        rememberForPaste(text)
        removeFloatBtn()
        window.getSelection()?.removeAllRanges()
      } else {
        showToast('找不到输入框：请先点一下你要写入的输入框，再点 +。')
      }
    })

    collectBtn.addEventListener('click', async () => {
      removeFloatBtn()
      window.getSelection()?.removeAllRanges()
      const count = await collectText(text)
      showToast(count > 0 ? `已收集第 ${count} 段` : '收集失败，请重试。')
    })

    document.body.appendChild(floatBtn)
    document.body.appendChild(plusBtn)
    document.body.appendChild(collectBtn)
    // No auto-dismiss timer: the bubble lives as long as the selection
    // does. onSelectionChange removes it when the selection is cleared or
    // shrinks, and the scroll handler below removes it when the selection
    // scrolls out of view.
  }

  function positionFloatBtn(rect) {
    const below = rect.bottom + 10
    const above = rect.top - 48
    const top =
      below + 40 <= window.innerHeight ? below : Math.max(8, above)
    // Three-button row (✏️ + 📋), centered on the selection and clamped
    // to the viewport: 3×40px buttons with 8px gaps = 136px wide.
    const rowWidth = 3 * 40 + 2 * 8
    const rowLeft = Math.max(
      8,
      Math.min(rect.left + rect.width / 2 - rowWidth / 2, window.innerWidth - rowWidth - 8),
    )
    floatBtn.style.left = `${rowLeft}px`
    floatBtn.style.top = `${top}px`
    if (plusBtn) {
      plusBtn.style.left = `${rowLeft + 48}px`
      plusBtn.style.top = `${top}px`
    }
    if (collectBtn) {
      collectBtn.style.left = `${rowLeft + 96}px`
      collectBtn.style.top = `${top}px`
    }
  }

  // The button is position:fixed, so follow the selection while the page
  // scrolls instead of leaving the bubble floating away from the text.
  const followSelection = debounce(() => {
    if (!floatBtn) return
    if (!currentRange && !currentField) return removeFloatBtn()
    const rect = captureRect()
    if (rect.bottom < 0 || rect.top > window.innerHeight) return removeFloatBtn()
    positionFloatBtn(rect)
  }, 100)
  window.addEventListener('scroll', followSelection, { passive: true, capture: true })
  window.addEventListener('resize', followSelection)

  function removeFloatBtn() {
    floatBtn?.remove()
    floatBtn = null
    plusBtn?.remove()
    plusBtn = null
    collectBtn?.remove()
    collectBtn = null
  }

  // Small floating message for actions that have no panel to show errors in
  // (e.g. tapping "+" with no input on the page).
  function showToast(message) {
    let toast = document.getElementById(`${FLOAT_ID}-toast`)
    if (!toast) {
      toast = document.createElement('div')
      toast.id = `${FLOAT_ID}-toast`
      Object.assign(toast.style, {
        position: 'fixed',
        left: '50%',
        bottom: '24px',
        transform: 'translateX(-50%)',
        maxWidth: '86vw',
        padding: '10px 16px',
        borderRadius: '999px',
        background: '#1c1d20',
        color: '#f7f8f8',
        border: '1px solid rgba(255,255,255,0.12)',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        fontSize: '13px',
        lineHeight: '1.4',
        textAlign: 'center',
        zIndex: '2147483647',
      })
      document.body.appendChild(toast)
    }
    toast.textContent = message
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.remove(), 3500)
  }

  // ----------------------------------------------------------------------- panel
  // Layout follows the container, not the device type (skill §0): narrow
  // screens get a bottom sheet, wide screens a side panel.
  function isWide() {
    const pageWidth = document.documentElement.clientWidth || window.innerWidth
    return pageWidth >= 600
  }

  async function openPanel() {
    removeFloatBtn()
    panel?.remove()

    // If chunks were collected, the panel works on all of them together —
    // the user collected them to rewrite as one piece. Append the current
    // selection too, unless it is already among the clips.
    panelSelectionText = currentText
    panelShowsClips = false
    panelClipCount = 0
    try {
      const { voxly_clips = [] } = await chrome.storage.local.get('voxly_clips')
      const clips = (Array.isArray(voxly_clips) ? voxly_clips : [])
        .map((c) => c?.text)
        .filter(Boolean)
      if (clips.length) {
        const parts = [...clips]
        if (!clips.includes(currentText)) parts.push(currentText)
        currentText = parts.join('\n\n')
        panelShowsClips = true
        panelClipCount = clips.length
      }
    } catch {
      // Storage unavailable — fall back to the current selection.
    }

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
        ${panelShowsClips ? `<button class="voxly-show-selection">含已收集的 ${panelClipCount} 段 · 只改写当前选中</button>` : ''}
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
          <button class="voxly-collect">📋 收集</button>
          <button class="voxly-insert">➕ 插入到光标</button>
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

    if (target.classList.contains('voxly-show-selection')) {
      // Back to rewriting only the selection the panel was opened from.
      currentText = panelSelectionText
      panelShowsClips = false
      panel.querySelector('.voxly-original').textContent = currentText
      panel.querySelector('.voxly-result').hidden = true
      panel.querySelector('.voxly-error').hidden = true
      target.remove()
      return
    }

    if (target.classList.contains('voxly-go')) {
      await runRewrite()
      return
    }

    if (target.classList.contains('voxly-copy')) {
      const text = panel.querySelector('.voxly-output').textContent
      if (await copyText(text)) {
        rememberForPaste(text)
        flash(target, '已复制')
      } else showError('复制失败，请手动选中文字复制。')
      return
    }

    if (target.classList.contains('voxly-collect')) {
      const text = panel.querySelector('.voxly-output').textContent
      if (panelShowsClips) {
        // The panel just rewrote the whole collection as one piece — the
        // polished whole replaces the raw chunks, so the popup pastes it
        // instead of the chunks plus the whole.
        try {
          await chrome.storage.local.set({ voxly_clips: [{ text, savedAt: Date.now() }] })
          flash(target, '已替换为全文')
        } catch {
          showError('收集失败，请重试。')
        }
      } else {
        const count = await collectText(text)
        if (count > 0) flash(target, `已收集 ${count}`)
        else showError('收集失败，请重试。')
      }
      return
    }

    if (target.classList.contains('voxly-insert')) {
      if (!insertAtCursor(panel.querySelector('.voxly-output').textContent)) {
        showError('找不到输入框：请先点一下你要写入的输入框，再点插入。')
      }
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

  function findEditableTarget() {
    // Where the user is writing: the focused editable first, then the last
    // one they tapped, then the field the selection came from.
    const active = document.activeElement
    if (isEditable(active)) return active
    if (lastEditable && lastEditable.isConnected) return lastEditable
    if (currentField && currentField.el.isConnected) return currentField.el
    return null
  }

  // Returns false when no editable target exists — callers show the error
  // themselves (panel error box vs. toast), since "+" has no panel open.
  function insertAtCursor(text) {
    // Append the text at the cursor instead of replacing anything:
    // after the first insert the caret sits right after the inserted text,
    // so the next insert lands right behind it — nothing is deleted.
    const target = findEditableTarget()
    if (!target) return false

    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      target.focus()
      // Collapse any selection to its END so the insert never deletes text.
      const caret = target.selectionEnd ?? target.value.length
      target.setRangeText(text, caret, caret, 'end')
      target.dispatchEvent(new Event('input', { bubbles: true }))
      closePanel()
      return true
    }

    // Rich-text editor (contenteditable, e.g. a Zhihu answer box).
    target.focus()
    const sel = window.getSelection()
    let range = null
    if (sel && sel.rangeCount > 0 && target.contains(sel.anchorNode)) {
      range = sel.getRangeAt(0)
      range.collapse(false) // collapse to end — never delete the selection
    } else {
      range = document.createRange()
      range.selectNodeContents(target)
      range.collapse(false)
      sel.removeAllRanges()
      sel.addRange(range)
    }
    // insertText keeps undo working in rich editors.
    if (!document.execCommand('insertText', false, text)) {
      range.insertNode(document.createTextNode(text))
      range.collapse(false)
      sel.removeAllRanges()
      sel.addRange(range)
    }
    target.dispatchEvent(new Event('input', { bubbles: true }))
    closePanel()
    return true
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
    #${PANEL_ID} .voxly-show-selection {
      display: block; margin-top: 6px; padding: 4px 10px; font-size: 11px;
      color: #828fff; background: rgba(94,106,210,0.12); cursor: pointer;
      border: 1px solid rgba(94,106,210,0.35); border-radius: 999px; font-family: inherit;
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
    #${PANEL_ID} .voxly-copy, #${PANEL_ID} .voxly-collect, #${PANEL_ID} .voxly-insert, #${PANEL_ID} .voxly-replace {
      flex: 1; padding: 9px 4px; border-radius: 6px; font-size: 13px; cursor: pointer;
      background: rgba(255,255,255,0.04); color: #d0d6e0;
      border: 1px solid rgba(255,255,255,0.08); font-family: inherit;
    }
    #${PANEL_ID} .voxly-copy:hover, #${PANEL_ID} .voxly-collect:hover, #${PANEL_ID} .voxly-insert:hover, #${PANEL_ID} .voxly-replace:hover {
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
