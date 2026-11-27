# Voxly — 小米浏览器扩展（v1）

把 Voxly 改写工具做成小米浏览器（手机 / Pad）扩展。按 `mibrowser-extension-dev` skill
（小米浏览器扩展开发规范）从桌面版 `chrome-extension/` 移植。

> English version below. / 英文版见下文。

## v1 能做什么

- 在任意网页上选中一段文字（长按选词或拖选），点页面上出现的 ✏️ 按钮
- 选语气改写：专业 / 口语 / 学术 / 说服 / 简洁
- 改写结果可复制，或直接替换回页面（输入框和正文选区都支持）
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

1. 把 `voxly-mibrowser-v1.0.2.zip` 传到手机上能找到的文件夹
2. 打开小米浏览器 → 扩展程序页 → 导入本地扩展文件，选这个 zip（直接导入，不用解压）
3. 确认扩展已启用，打开任意网页、选中一段文字，点 ✏️ 按钮验证
4. 本地改代码后要更新版本号、重新打包再导入；源文件改动不会自动热更新

## 后续可以加的（v2）

- 登录：登录后 50 次/天 + My Voice 语气（需要一套手机端可行的登录方案，不读网站 cookie）
- 侧面板（side_panel）：手机上以底部抽屉展示

## 更新记录

- v1.0.2（2026-11-27）：界面文案全部改成中文（面向中国用户）；本说明改成中英双语。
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

- Select text on any web page (long-press or drag), then tap the ✏️ button that appears
- Rewrite it in one of five tones: Professional / Casual / Academic / Persuasive / Concise
- Copy the result, or replace the selection in place (works for page text and input fields)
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

1. Copy `voxly-mibrowser-v1.0.2.zip` to a folder you can find on the phone
2. Open Xiaomi Browser → Extensions page → Import local extension, and pick the zip (import it directly, no need to unzip)
3. Confirm the extension is enabled, open any web page, select some text, and tap the ✏️ button to verify
4. After editing the code locally, bump the version, repackage, and re-import — source changes do not hot-reload

## Possible additions (v2)

- Sign-in: 50 rewrites/day + My Voice tone after signing in (needs a mobile-friendly sign-in flow that does not read the website's cookie)
- Side panel (side_panel): shown as a bottom drawer on phones

## Changelog

- v1.0.2 (2026-11-27): UI copy fully localized to Chinese (for users in China); this README is now bilingual (Chinese + English).
- v1.0.1 (2026-11-27): fixed the popup being cut off in the mobile browser — added a viewport meta tag and made the width follow the container (no more fixed 300px); bumped the version before repackaging, as the skill requires.

## Files

- `manifest.json` — MV3 manifest, permissions trimmed per the skill's permission table
- `background.js` — service worker, does two things: anonymous rewrites and balance checks
- `content.js` — selection bubble + rewrite panel (styles included)
- `popup.html` / `popup.js` — toolbar popup: remaining balance + open tool page
- `icon16.png` / `icon48.png` / `icon128.png` — icons reused from the desktop build
