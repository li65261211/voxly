// Voxly popup — Xiaomi Browser build. Anonymous trial balance only;
// sign-in lives on the website for now (v1 has no in-extension login).

const TOOL_URL = 'https://voxly.crafthub.ccwu.cc/tool'

async function init() {
  const status = document.getElementById('status')
  const usage = document.getElementById('usage')

  document.getElementById('open-tool').addEventListener('click', () => {
    chrome.tabs.create({ url: TOOL_URL })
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
