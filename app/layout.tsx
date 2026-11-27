import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Voxly — 你的声音，不是 AI 的声音',
  description:
    '改写任意文字，同时保留你独特的写作风格。支持邮件、LinkedIn、Twitter 等场景，每天免费改写 50 次。',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          background: '#08090a',
          color: '#f7f8f8',
          fontFamily:
            'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        {children}
      </body>
    </html>
  )
}
