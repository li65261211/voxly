// Voxly popup — Xiaomi Browser build. Anonymous trial balance only;
// sign-in lives on the website for now (v1 has no in-extension login).

const TOOL_URL = 'https://voxly.crafthub.ccwu.cc/tool'

async function init() {
  const status = document.getElementById('status')
  const usage = document.getElementById('usage')

  document.getElementById('open-tool').addEventListener('click', () => {
    chrome.tabs.create({ url: TOOL_URL })
  })

  // Cross-tab paste: show the last copied text, and paste it at the cursor
  // of the input on the CURRENT tab (usually the draft page).
  const clipSection = document.getElementById('clip-section')
  const clipPreview = document.getElementById('clip-preview')
  const pasteBtn = document.getElementById('paste-clip')
  const pasteStatus = document.getElementById('paste-status')
  const noClipHint = document.getElementById('no-clip-hint')

  try {
    const { voxly_clip } = await chrome.storage.local.get('voxly_clip')
    if (voxly_clip?.text) {
      const text = voxly_clip.text
      clipPreview.textContent = text.length > 80 ? text.slice(0, 80) + '…' : text
      clipSection.hidden = false
    }
  } catch {
    // No stored clip — the section stays hidden.
  }

  // Collected chunks: show them and paste them all at once.
  const clipsSection = document.getElementById('clips-section')
  const clipsCount = document.getElementById('clips-count')
  const clipsList = document.getElementById('clips-list')
  const pasteAllBtn = document.getElementById('paste-all')
  const pasteAllStatus = document.getElementById('paste-all-status')
  const clearClipsBtn = document.getElementById('clear-clips')

  async function renderClips() {
    let clips = []
    try {
      const { voxly_clips = [] } = await chrome.storage.local.get('voxly_clips')
      clips = Array.isArray(voxly_clips) ? voxly_clips : []
    } catch {
      clips = []
    }
    if (!clips.length) {
      clipsSection.hidden = true
      return false
    }
    clipsCount.textContent = `已收集 ${clips.length} 段`
    clipsList.innerHTML = ''
    clips.slice(0, 3).forEach((clip, i) => {
      const div = document.createElement('div')
      div.className = 'clip-item'
      const num = document.createElement('span')
      num.textContent = `${i + 1}.`
      div.appendChild(num)
      div.appendChild(
        document.createTextNode(
          clip.text.length > 60 ? clip.text.slice(0, 60) + '…' : clip.text,
        ),
      )
      clipsList.appendChild(div)
    })
    if (clips.length > 3) {
      const more = document.createElement('div')
      more.className = 'clip-item'
      more.textContent = `…还有 ${clips.length - 3} 段`
      clipsList.appendChild(more)
    }
    clipsSection.hidden = false
    return true
  }

  const hasClips = await renderClips()
  if (!hasClips && clipSection.hidden) noClipHint.hidden = false

  pasteAllBtn.addEventListener('click', async () => {
    pasteAllBtn.disabled = true
    pasteAllStatus.textContent = '正在粘贴…'
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) throw new Error('no tab')
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'VOXLY_PASTE_ALL' })
      if (res?.ok) {
        pasteAllStatus.textContent = `已粘贴 ${res.count} 段`
        setTimeout(() => window.close(), 900)
      } else if (res?.reason === 'no-target') {
        pasteAllStatus.textContent = '找不到输入框：请先点一下你要写入的输入框，再点粘贴。'
      } else if (res?.reason === 'empty') {
        pasteAllStatus.textContent = '还没有收集过内容。'
      } else {
        pasteAllStatus.textContent = '粘贴失败，请重试。'
      }
    } catch {
      pasteAllStatus.textContent = '这个页面不支持粘贴（请在普通网页上使用，或刷新页面后重试）。'
    } finally {
      pasteAllBtn.disabled = false
    }
  })

  clearClipsBtn.addEventListener('click', async () => {
    await chrome.storage.local.remove('voxly_clips')
    clipsSection.hidden = true
    if (clipSection.hidden) noClipHint.hidden = false
  })

  pasteBtn.addEventListener('click', async () => {
    pasteBtn.disabled = true
    pasteStatus.textContent = '正在粘贴…'
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) throw new Error('no tab')
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'VOXLY_PASTE' })
      if (res?.ok) {
        pasteStatus.textContent = '已插入到光标处'
        setTimeout(() => window.close(), 900)
      } else if (res?.reason === 'no-target') {
        pasteStatus.textContent = '找不到输入框：请先点一下你要写入的输入框，再点粘贴。'
      } else if (res?.reason === 'empty') {
        pasteStatus.textContent = '还没有复制过内容。'
      } else {
        pasteStatus.textContent = '粘贴失败，请重试。'
      }
    } catch {
      pasteStatus.textContent = '这个页面不支持粘贴（请在普通网页上使用，或刷新页面后重试）。'
    } finally {
      pasteBtn.disabled = false
    }
  })

  let response
  try {
    response = await chrome.runtime.sendMessage({ type: 'GET_TRIAL' })
  } catch (err) {
    status.textContent = '后台服务不可用——请重新导入扩展。'
    return
  }

  if (!response?.ok) {
    status.textContent = '额度查询失败，改写时仍会显示剩余次数。'
    return
  }

  const { trialLeft, trialLimit } = response.data
  if (typeof trialLeft === 'number') {
    status.textContent = '匿名试用，无需登录'
    usage.textContent = `今日剩余 ${trialLeft}/${trialLimit ?? 5} 次免费改写`
  } else {
    status.textContent = '匿名试用，无需登录'
    usage.textContent = '每天 5 次免费改写'
  }
}

init()
