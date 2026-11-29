# Voxly — 小米浏览器扩展（v1）

把 Voxly 改写工具做成小米浏览器（手机 / Pad）扩展。按 `mibrowser-extension-dev` skill
（小米浏览器扩展开发规范）从桌面版 `chrome-extension/` 移植。

> English version below. / 英文版见下文。

## v1 能做什么

- 在任意网页上选中一段文字（长按选词或拖选），点选区下方出现的 ✏️ 按钮（放下方是为了避开浏览器自带的选中工具栏）；✏️ 旁边还有个 ➕，点它直接把选中的原文追加到你正在写的输入框光标处，不改写、不用开面板；再旁边有个 📋，点它把这段文字收集起来，攒几段之后一次粘完
- 选语气改写：专业 / 口语 / 学术 / 说服 / 简洁
- 改写结果可复制，或直接替换回页面（输入框和正文选区都支持）；「➕ 插入到光标」会把改写结果追加到你正在写的输入框光标处，不删任何已有文字，第二次插入就接在第一次后面
- 匿名试用：每天免费 5 次，剩余额度由服务端返回、面板和弹窗里都会显示
- 点工具栏图标看剩余额度，或打开 Voxly 工具页

## 和桌面版的区别（按 skill 要求改的）

| 桌面版 | 小米版 v1 |
| --- | --- |
| 右键菜单「Rewrite with Voxly」 | 删掉——skill 不采用 contextMenus，入口改成选中后的 ✏️ 悬浮按钮 |
| Ctrl+Shift+R 快捷键 | 删掉——手机上没有桌面快捷键 |
| 登录后用 50 次/天 + My Voice | 暂缓——桌面版靠读 Supabase cookie 登录，手机端不直接照搬；v1 只走匿名 5 次/天 |
| My Voice 语气 | 删掉——匿名调用会被 API 拒绝（400，需要已训练的 voice profile） |
| clipboardWrite 权限 | 删掉——改用 popup/内容脚本里的 navigator.clipboard（用户手势内），失败时用 execCommand 兜底 |
| config.js（localhost:3000 占位配置） | 删掉——API 地址直接写死 `https://voxly.crafthub.ccwu.cc` |
| 本地 localStorage 计次（50/天） | 删掉——剩余额度以服务端 trialLeft 为准 |
| 权限 storage / tabs / cookies / activeTab / contextMenus / clipboardWrite | 只留 storage、tabs；host_permissions 只留 `https://voxly.crafthub.ccwu.cc/*` |

## 面板布局

按容器宽度自适应（skill §0，不按端类型写死尺寸）：

- 宽度 ≥ 600px：右侧悬浮面板（340px）
- 宽度 < 600px：底部通栏面板

弹窗（popup）同样跟随容器宽度，不写死宽度，并带 viewport 声明。

## 安装（小米浏览器，手机 / Pad 同一路径）

1. 把 `voxly-mibrowser-v1.1.2.zip` 传到手机上能找到的文件夹
2. 打开小米浏览器 → 扩展程序页 → 导入本地扩展文件，选这个 zip（直接导入，不用解压）
3. 确认扩展已启用，打开任意网页、选中一段文字，点 ✏️ 按钮验证
4. 本地改代码后要更新版本号、重新打包再导入；源文件改动不会自动热更新

## 后续可以加的（v2）

- 登录：登录后 50 次/天 + My Voice 语气（需要一套手机端可行的登录方案，不读网站 cookie）
- 侧面板（side_panel）：手机上以底部抽屉展示

## 更新记录

- 收集多段一起粘：选一段文字点气泡上的 📋（或改写后在结果里点「📋 收集」），一段一段攒起来（最多 20 段）；攒好之后点 ✏️，面板里的原文就是攒的全部内容（加上当前选中的那段），一次改写就是整段的；只想改写当前选中时，点原文下面那行「只改写当前选中」。切到写东西的页面，点一下输入框放好光标，再点扩展图标，点「全部粘贴到当前页光标处」，几段就按收集顺序、每段空一行追加到光标后面，粘完点「清空已收集的内容」再攒下一批。
- v1.1.2（2026-11-27）：扩展详情页的名字和描述也改成中文了（之前是英文的 "Voxly — AI Text Rewriter"）。
- v1.1.1（2026-11-27）：攒好多段后点 ✏️，面板原文就是攒的全部内容（加上当前选中那段，不重复），一次改写整段；想只改当前选中就点原文下的「只改写当前选中」。在面板里把全文改写后点「📋 收集」，会用改写好的全文替换掉原来攒的几段，免得弹出框里既有散段又有全文。
- v1.1.0（2026-11-27）：新增多段收集——气泡上加了 📋 按钮，改写结果里也加了「📋 收集」；弹出框里能看到已收集的段数和内容，点「全部粘贴到当前页光标处」一次粘完（段与段之间空一行），点「清空已收集的内容」重新开始攒。
- v1.0.9（2026-11-27）：跨标签页粘贴——总结写在另一个标签页的网页上时，点面板里的「复制」（或 ✏️ 旁的 ➕）会把内容记下来；切到写东西的页面，先点一下输入框放好光标，再点扩展图标，在弹出框里点「粘贴到当前页光标处」，内容就追加到光标后面，插完光标停在新内容后，下一次粘贴接在上一次后面，不会盖掉之前的内容。
- v1.0.8（2026-11-27）：修了「第一次复制后，选新内容不出小图标」的问题——之前面板开着时所有选区变化都被忽略，面板里一直是旧原文；现在面板开着时选中一段新文字，会关掉旧面板、给新文字弹出 ✏️ 和 ➕（面板里选中改写结果、点气泡那一下重复触发时不会误关）。
- v1.0.7（2026-11-27）：✏️ 旁边加了个 ➕ 按钮——点它直接把选中的原文追加到正在写的输入框光标处，不改写、不用开面板；插完光标停在新内容后面，下一次追加接在上一次后面。找不到输入框时底部会弹出提示。
- v1.0.6（2026-11-27）：新增「➕ 插入到光标」按钮——把改写结果追加到正在写的输入框光标处，不替换、不删已有文字；插完光标停在新内容后面，下一次插入就接在上一次后面。输入框要在同一网页里，先点一下输入框再插入；找不到输入框时会提示。
- v1.0.5（2026-11-27）：修点开 ✏️ 后小图标还留在面板上的问题——面板打开期间选区还留在页面后面，选区变化事件会把按钮重新造出来；现在面板开着时一律不弹按钮。
- v1.0.4（2026-11-27）：✏️ 按钮不再 8 秒自动消失——只要选区还在就一直显示（点别处取消选区、或选区滚出屏幕时才消失）；滚动页面时按钮会跟着选区走。
- v1.0.3（2026-11-27）：✏️ 悬浮按钮改到选区下方（浏览器自带的选中工具栏在选区上方，之前会叠在一起）；选区贴近屏幕底部放不下时才改回上方。
- v1.0.1（2026-11-27）：修 popup 在手机浏览器上显示不全——加 viewport meta，宽度改跟随容器（不再写死 300px），按 skill 要求本地改完升版本号再重新打包导入。

## 文件

- `manifest.json` — MV3 清单，权限已按 skill 权限表精简
- `background.js` — Service Worker，只做两件事：匿名改写、查剩余额度
- `content.js` — 选中气泡 + 改写面板（含样式）
- `popup.html` / `popup.js` — 工具栏弹窗：剩余额度 + 打开工具页
- `icon16.png` / `icon48.png` / `icon128.png` — 复用桌面版图标

---

# Voxly — Xiaomi Browser Extension (v1)

A Xiaomi Browser (phone / Pad) extension for the Voxly rewriting tool. Ported from
the desktop `chrome-extension/` build following the `mibrowser-extension-dev` skill
(Xiaomi Browser extension development guide).

## What v1 does

- Select text on any web page (long-press or drag), then tap the ✏️ button that appears below the selection (below, so it does not overlap the browser's own selection toolbar). The ➕ next to it appends the selected text as-is to the cursor of the input you are writing in — no rewrite, no panel needed. The 📋 next to that collects the chunk so several can be pasted together later
- Rewrite it in one of five tones: Professional / Casual / Academic / Persuasive / Concise
- Copy the result, replace the selection in place (works for page text and input fields), or tap "➕ Insert at cursor" to append the rewrite at the cursor of the input you are writing in — it never deletes existing text, so a second insert lands right after the first
- Anonymous trial: 5 free rewrites per day; the remaining balance comes from the server and is shown in the panel and the popup
- Tap the toolbar icon to check the remaining balance or open the Voxly tool page

## Differences from the desktop build (required by the skill)

| Desktop | Xiaomi build v1 |
| --- | --- |
| Right-click menu "Rewrite with Voxly" | Removed — the skill does not adopt contextMenus; entry point is the ✏️ floating button after selecting text |
| Ctrl+Shift+R shortcut | Removed — no desktop shortcuts on phones |
| 50 rewrites/day + My Voice after sign-in | Deferred — the desktop build signs in by reading the Supabase cookie, which does not port to mobile as-is; v1 is anonymous-only (5/day) |
| My Voice tone | Removed — anonymous calls are rejected by the API (400, needs a trained voice profile) |
| clipboardWrite permission | Removed — uses navigator.clipboard inside the popup/content script (user gesture), with an execCommand fallback |
| config.js (localhost:3000 placeholder) | Removed — the API base URL is hardcoded to `https://voxly.crafthub.ccwu.cc` |
| Local localStorage counter (50/day) | Removed — the remaining balance comes from the server (trialLeft) |
| Permissions storage / tabs / cookies / activeTab / contextMenus / clipboardWrite | Only storage and tabs remain; host_permissions only `https://voxly.crafthub.ccwu.cc/*` |

## Panel layout

Adapts to the container width (skill §0 — never hardcode sizes by device type):

- Width ≥ 600px: floating side panel (340px)
- Width < 600px: full-width bottom sheet

The popup follows the container width too (no fixed width) and declares a viewport.

## Install (Xiaomi Browser, same steps on phone and Pad)

1. Copy `voxly-mibrowser-v1.1.2.zip` to a folder you can find on the phone
2. Open Xiaomi Browser → Extensions page → Import local extension, and pick the zip (import it directly, no need to unzip)
3. Confirm the extension is enabled, open any web page, select some text, and tap the ✏️ button to verify
4. After editing the code locally, bump the version, repackage, and re-import — source changes do not hot-reload

## Possible additions (v2)

- Sign-in: 50 rewrites/day + My Voice tone after signing in (needs a mobile-friendly sign-in flow that does not read the website's cookie)
- Side panel (side_panel): shown as a bottom drawer on phones

## Changelog

- Collect several chunks and paste them together: tap the 📋 on the bubble for each chunk (or "📋 收集" on a rewrite result) to collect them (up to 20); once collected, tap the ✏️ and the panel's original text is the whole collection (plus the current selection, without duplicates), so one rewrite covers everything — tap "只改写当前选中" under the original text to rewrite only the current selection instead. On the draft page, tap the input once to place the cursor, open the extension popup and tap "全部粘贴到当前页光标处" — the chunks paste in collection order, separated by a blank line. Tap "清空已收集的内容" to start a new batch.
- v1.1.2 (2026-11-27): the extension's name and description on its details page are now in Chinese too (they were in English before).
- v1.1.1 (2026-11-27): after collecting several chunks, tapping the ✏️ opens the panel with all collected chunks as the original text (plus the current selection, deduplicated), so one rewrite covers the whole piece; "只改写当前选中" under the original text switches back to just the current selection. Collecting the rewritten whole from the panel replaces the raw chunks with it, so the popup doesn't hold both the pieces and the whole.
- v1.1.0 (2026-11-27): added multi-chunk collection — a 📋 button on the bubble and a "📋 收集" button on rewrite results; the popup shows the collected count and contents, pastes them all at once ("全部粘贴到当前页光标处", one blank line between chunks), and clears the batch ("清空已收集的内容").
- v1.0.9 (2026-11-27): cross-tab paste — when the draft lives on a web page in another tab, tapping "复制" in the panel (or the ➕ next to the ✏️) remembers the text; switch to the draft page, tap the input once to place the cursor, open the extension popup and tap "粘贴到当前页光标处" to append it at the cursor. The caret stays after the inserted text, so the next paste follows the previous one instead of replacing it.
- v1.0.8 (2026-11-27): fixed "after the first copy, selecting new text shows no bubble" — with the panel open, all selection changes used to be ignored, leaving the panel stuck on the old text; now selecting new text while the panel is open closes the old panel and pops the ✏️ and ➕ for the new selection (selecting the rewrite output inside the panel, or the bubble tap re-firing the same selection, won't close it by mistake).
- v1.0.7 (2026-11-27): added a ➕ button next to the ✏️ — tap it to append the selected text as-is to the cursor of the input you are writing in, without rewriting and without opening the panel; the caret stays after the inserted text, so the next append follows the previous one. If no input is found, a toast explains to tap the input first.
- v1.0.6 (2026-11-27): added a "➕ Insert at cursor" button — appends the rewrite at the cursor of the input you are writing in, without replacing or deleting anything; the caret stays after the inserted text, so the next insert follows the previous one. The input must be on the same web page (tap it first); if no input is found, the panel says so.
- v1.0.5 (2026-11-27): fixed the ✏️ button staying on top of the panel after tapping it — the page selection stays alive behind the panel, and its selection-change events re-created the button; the button is now suppressed entirely while the panel is open.
- v1.0.4 (2026-11-27): the ✏️ button no longer auto-dismisses after 8 seconds — it stays as long as the selection is alive (it disappears when the selection is cleared or scrolls out of view), and it follows the selection while scrolling.
- v1.0.3 (2026-11-27): the ✏️ floating button now sits below the selection (the browser's own selection toolbar sits above it, and the two used to overlap); it only falls back to above when the selection is near the bottom edge of the screen.
- v1.0.1 (2026-11-27): fixed the popup being cut off in the mobile browser — added a viewport meta tag and made the width follow the container (no more fixed 300px); bumped the version before repackaging, as the skill requires.

## Files

- `manifest.json` — MV3 manifest, permissions trimmed per the skill's permission table
- `background.js` — service worker, does two things: anonymous rewrites and balance checks
- `content.js` — selection bubble + rewrite panel (styles included)
- `popup.html` / `popup.js` — toolbar popup: remaining balance + open tool page
- `icon16.png` / `icon48.png` / `icon128.png` — icons reused from the desktop build
