import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '隐私政策 — Voxly',
  description: 'Voxly 如何收集、使用和保护你的数据。',
}

const sections: { heading: string; body: string[] }[] = [
  {
    heading: '我们收集什么',
    body: [
      '账号数据（使用 Google 登录时）：你的邮箱地址和显示名称，用于识别账号、执行用量额度、保存你的声音档案。',
      '你提交改写的文字：发送给我们的 AI 服务商生成改写结果，并保存在你的历史记录里，方便你回看。',
      '声音样本（仅在使用「我的声音」训练时）：你提供的样本文本，以及据此生成的风格档案。',
      '用量数据：你的改写次数，用于执行免费额度的限制。',
      '匿名试用：未登录使用 Voxly 时，我们会保存你 IP 地址的加盐哈希值和当日计数器，用于执行每天 5 次的试用上限。我们不会为此存储原始 IP 地址。',
    ],
  },
  {
    heading: '我们如何使用这些数据',
    body: [
      '提供服务：改写你的文字、保存你的历史记录、应用你的声音档案。',
      '对免费账号执行合理使用限制。',
      '我们不出售你的数据，也不会用你的文字或声音样本训练 AI 模型。',
    ],
  },
  {
    heading: '第三方服务',
    body: [
      'Supabase——提供数据库和登录服务。',
      'Google Gemini——运行 AI 模型；你提交的文字会发送到 Google 的 Gemini API 生成改写结果。',
      'Vercel——托管本网站。',
      'Google——处理 Google 登录（OAuth）。我们只会收到你的邮箱地址和基本资料。',
    ],
  },
  {
    heading: '数据保留与你的权利',
    body: [
      '账号数据会在账号存续期间保留。你可以随时发邮件给我们（见下文）索取数据副本或要求删除；我们会在 30 天内删除你的个人资料、历史记录和声音数据。',
      '匿名试用计数器会在 24 小时后自动过期。',
    ],
  },
  {
    heading: '未成年人',
    body: [
      'Voxly 不面向 13 岁以下儿童，我们也不会有意收集他们的数据。',
    ],
  },
  {
    heading: '政策变更',
    body: [
      '如果我们实质性修改本政策，会在下方注明新的生效日期。',
    ],
  },
  {
    heading: '联系我们',
    body: [
      '关于本政策或你的数据有任何问题，请发邮件到：li604161176@gmail.com。',
    ],
  },
]

export default function PrivacyPage() {
  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#08090a',
        color: '#f7f8f8',
        padding: '48px 24px 80px',
        fontFamily:
          'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <a
          href="/"
          style={{
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: -0.5,
            color: '#f7f8f8',
            textDecoration: 'none',
          }}
        >
          voxly
        </a>

        <h1
          style={{
            fontSize: 34,
            fontWeight: 600,
            letterSpacing: -1,
            margin: '32px 0 8px',
          }}
        >
          隐私政策
        </h1>
        <p style={{ color: '#8a8f98', fontSize: 13, margin: '0 0 40px' }}>
          生效日期：2026 年 10 月 2 日
        </p>

        {sections.map((s) => (
          <section key={s.heading} style={{ marginBottom: 32 }}>
            <h2
              style={{
                fontSize: 18,
                fontWeight: 600,
                margin: '0 0 12px',
                color: '#d0d6e0',
              }}
            >
              {s.heading}
            </h2>
            <ul
              style={{
                margin: 0,
                paddingLeft: 20,
                color: '#a7adb8',
                fontSize: 14,
                lineHeight: 1.8,
              }}
            >
              {s.body.map((p, i) => (
                <li key={i} style={{ marginBottom: 6 }}>
                  {p}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  )
}
