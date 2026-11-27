import type { Metadata } from 'next'
import ToolClient from './ToolClient'

export const metadata: Metadata = {
  title: 'Voxly — 保留你声音的 AI 改写工具',
  description:
    '几秒改写任意文字。可选语气——专业、口语、学术、说服、简洁——或训练 Voxly 用你真实的声音改写。',
}

export default function ToolPage() {
  return <ToolClient />
}
