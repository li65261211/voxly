// Voxly background service worker (MV3) — Xiaomi Browser build.
// Owns all network calls so the content script never touches the API directly.
//
// v1 is anonymous-only: the Voxly API gives 5 free rewrites per IP per UTC
// day without sign-in (trialLeft comes back in every response). Login and
// My Voice are deferred — the desktop build's cookie-based Supabase session
// does not port to the mobile browser as-is.

const API_BASE = 'https://voxly.crafthub.ccwu.cc'

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.type) {
    case 'REWRITE_REQUEST':
      handleRewrite(message.payload)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) => sendResponse({ ok: false, error: err.message }))
      return true // keep the channel open for the async reply

    case 'GET_TRIAL':
      getTrial()
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) => sendResponse({ ok: false, error: err.message }))
      return true

    default:
      return false
  }
})

/** Anonymous quota for this IP today: { trialLeft, trialLimit }. */
async function getTrial() {
  const res = await fetch(`${API_BASE}/api/rewrite`)
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}))
    throw new Error(detail.error ?? `额度查询失败（${res.status}）`)
  }
  const json = await res.json()
  if (json.loggedIn) return { trialLeft: null, trialLimit: null, loggedIn: true }
  return {
    trialLeft: typeof json.trialLeft === 'number' ? json.trialLeft : null,
    trialLimit: typeof json.trialLimit === 'number' ? json.trialLimit : 5,
    loggedIn: false,
  }
}

async function handleRewrite({ text, tone }) {
  if (!text || !tone) throw new Error('缺少文字或语气')

  const res = await fetch(`${API_BASE}/api/rewrite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, tone }),
  })

  const json = await res.json().catch(() => ({}))

  if (res.status === 429) {
    // 匿名试用今日已用完——服务端返回的是英文提示，这里直接给中文。
    throw new Error('今日 5 次免费试用已用完，登录 Voxly 网站后每天可免费改写 50 次。')
  }
  if (!res.ok) {
    throw new Error(json.error ?? `改写失败（${res.status}）`)
  }

  return {
    original: text,
    rewritten: json.result,
    tone,
    trialLeft: typeof json.trialLeft === 'number' ? json.trialLeft : null,
  }
}
