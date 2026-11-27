'use client'

import { useEffect, useState } from 'react'
import { getSupabase, isSupabaseConfigured, type StyleDNA } from '@/lib/supabase'

const TONES = [
  { id: 'my_voice', label: '✨ 我的声音' },
  { id: 'professional', label: '专业' },
  { id: 'casual', label: '口语' },
  { id: 'academic', label: '学术' },
  { id: 'persuasive', label: '说服' },
  { id: 'concise', label: '简洁' },
] as const

type ToneId = (typeof TONES)[number]['id']

// Must match the limits enforced by app/api/rewrite/route.ts.
const DAILY_FREE_LIMIT = 50
const TRIAL_LIMIT = 5
const MAX_INPUT_CHARS = 5000

export default function ToolClient() {
  const [email, setEmail] = useState<string | null>(null)
  const [isPro, setIsPro] = useState(false)
  const [dailyUsed, setDailyUsed] = useState(0)
  const [trialLeft, setTrialLeft] = useState<number | null>(null)
  const [styleProfile, setStyleProfile] = useState<StyleDNA | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const [input, setInput] = useState('')
  const [tone, setTone] = useState<ToneId>('professional')
  const [output, setOutput] = useState<string | null>(null)
  const [isRewriting, setIsRewriting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const configured = isSupabaseConfigured()

  useEffect(() => {
    if (!configured) {
      setIsLoading(false)
      return
    }
    void loadSession()
  }, [configured])

  async function loadSession() {
    try {
      const supabase = getSupabase()
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session?.user) {
        // Anonymous visitor: fetch the free-trial balance (5/day per IP).
        try {
          const res = await fetch('/api/rewrite')
          const data = await res.json()
          if (res.ok && typeof data.trialLeft === 'number') {
            setTrialLeft(data.trialLeft)
          } else {
            setTrialLeft(TRIAL_LIMIT)
          }
        } catch {
          setTrialLeft(TRIAL_LIMIT)
        }
        setIsLoading(false)
        return
      }

      setEmail(session.user.email ?? null)
      const userId = session.user.id
      const { data } = await supabase
        .from('profiles')
        .select('is_pro, style_profile')
        .eq('id', userId)
        .single()

      if (data) {
        setIsPro(Boolean(data.is_pro))
        const profile = (data.style_profile as StyleDNA) ?? null
        setStyleProfile(profile)
        if (profile) setTone('my_voice')
      }

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const { count } = await supabase
        .from('rewrites')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', since)
      setDailyUsed(count ?? 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载会话失败')
    } finally {
      setIsLoading(false)
    }
  }

  async function signIn() {
    try {
      await getSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/tool` },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败')
    }
  }

  async function handleRewrite() {
    const text = input.trim()
    if (!text || isRewriting) return
    setError(null)
    setOutput(null)
    setCopied(false)
    setIsRewriting(true)
    try {
      const {
        data: { session },
      } = await getSupabase().auth.getSession()

      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`
      }

      const res = await fetch('/api/rewrite', {
        method: 'POST',
        headers,
        body: JSON.stringify({ text, tone }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 429 && typeof data.trialLeft === 'number') {
          setTrialLeft(data.trialLeft)
        }
        throw new Error(data.error || '改写失败')
      }
      setOutput(data.result)
      if (data.anonymous && typeof data.trialLeft === 'number') {
        setTrialLeft(data.trialLeft)
      } else {
        setDailyUsed((n) => n + 1)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '改写失败')
    } finally {
      setIsRewriting(false)
    }
  }

  async function handleCopy() {
    if (!output) return
    try {
      await navigator.clipboard.writeText(output)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('复制失败，请手动选中文字复制。')
    }
  }

  const freeLeft = Math.max(0, DAILY_FREE_LIMIT - dailyUsed)

  return (
    <main style={page}>
      <div style={container}>
        <header style={header}>
          <a href="/" style={logo}>
            voxly
          </a>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {email ? (
              <>
                <span style={{ fontSize: 12, color: '#8a8f98' }}>
                  {isPro ? (
                    <span style={{ color: '#828fff', fontWeight: 600 }}>Pro</span>
                  ) : (
                    `今日免费剩余 ${freeLeft}/${DAILY_FREE_LIMIT} 次`
                  )}
                </span>
                <a href="/dashboard" style={ghostLink}>
                  控制台
                </a>
              </>
            ) : (
              <>
                <span style={{ fontSize: 12, color: '#8a8f98' }}>
                  {trialLeft === null
                    ? '免费试用'
                    : `今日剩余 ${trialLeft}/${TRIAL_LIMIT} 次`}
                </span>
                <button style={signInBtn} onClick={signIn}>
                  登录
                </button>
              </>
            )}
          </div>
        </header>

        <h1 style={h1}>用你自己的声音改写</h1>
        <p style={sub}>
          粘贴任意文字，选个语气，几秒就能得到更出色的版本——不用安装，不用装扩展。
        </p>

        {isLoading ? (
          <p style={muted}>加载中…</p>
        ) : !configured ? (
          <p style={muted}>
            Supabase 尚未配置。请在 <code style={code}>.env.local</code> 里设置{' '}
            <code style={code}>NEXT_PUBLIC_SUPABASE_URL</code> 和{' '}
            <code style={code}>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>。
          </p>
        ) : (
          <>
            {!email && (
              <div style={hintBanner}>
                🎁 你正在使用免费试用——今天还剩{' '}
                {trialLeft === null ? (
                  '几次'
                ) : trialLeft > 0 ? (
                  <strong>{trialLeft}</strong>
                ) : (
                  '0'
                )}{' '}
                / {TRIAL_LIMIT} 次改写。{' '}
                <button
                  onClick={signIn}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#a3adff',
                    textDecoration: 'underline',
                  }}
                >
                  使用 Google 登录
                </button>{' '}
                后每天可免费改写 {DAILY_FREE_LIMIT} 次，还能拥有自己的声音档案。
              </div>
            )}
            {email && !styleProfile && (
              <div style={hintBanner}>
                ✨ 想让改写听起来像<em>你自己</em>写的？去{' '}
                <a href="/dashboard" style={inlineLink}>
                  控制台训练你的声音
                </a>{' '}
                ，只要 2 分钟。
              </div>
            )}

            <div style={card}>
              <div style={labelRow}>
                <span style={cardLabel}>你的文字</span>
                <span style={{ fontSize: 11, color: '#62666d' }}>
                  {input.length}/{MAX_INPUT_CHARS}
                </span>
              </div>
              <textarea
                rows={6}
                style={textarea}
                value={input}
                maxLength={MAX_INPUT_CHARS}
                onChange={(e) => setInput(e.target.value)}
                placeholder="粘贴邮件、帖子、段落——任何你想改写的文字…"
              />

              <div style={{ ...labelRow, marginTop: 18 }}>
                <span style={cardLabel}>语气</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {TONES.map((t) => {
                  const disabled =
                    t.id === 'my_voice' && (!email || !styleProfile)
                  const active = tone === t.id
                  return (
                    <button
                      key={t.id}
                      disabled={disabled}
                      onClick={() => setTone(t.id)}
                      title={
                        disabled
                          ? !email
                            ? '请先登录并训练你的声音'
                            : '请先在控制台训练你的声音'
                          : undefined
                      }
                      style={{
                        ...pill,
                        ...(active ? pillActive : {}),
                        ...(disabled ? pillDisabled : {}),
                      }}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>

              <button
                style={{
                  ...primaryBtn,
                  width: '100%',
                  marginTop: 20,
                  opacity: !input.trim() || isRewriting ? 0.6 : 1,
                  cursor:
                    !input.trim() || isRewriting ? 'not-allowed' : 'pointer',
                }}
                disabled={!input.trim() || isRewriting}
                onClick={handleRewrite}
              >
                {isRewriting ? '改写中…' : '改写'}
              </button>
              {error && <p style={errorText}>{error}</p>}
            </div>

            {output && (
              <div style={{ ...card, marginTop: 16, borderColor: 'rgba(94,106,210,0.35)' }}>
                <div style={labelRow}>
                  <span style={{ ...cardLabel, color: '#828fff' }}>
                    改写结果
                  </span>
                  <button style={copyBtn} onClick={handleCopy}>
                    {copied ? '✓ 已复制' : '复制'}
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                  {output}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}

const page: React.CSSProperties = {
  minHeight: '100vh',
  background: '#08090a',
  color: '#f7f8f8',
  padding: 24,
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
}
const container: React.CSSProperties = { maxWidth: 720, margin: '0 auto' }
const header: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 48,
  paddingTop: 8,
}
const logo: React.CSSProperties = {
  fontSize: 22,
  fontWeight: 700,
  letterSpacing: -0.5,
  color: '#f7f8f8',
  textDecoration: 'none',
}
const signInBtn: React.CSSProperties = {
  fontSize: 12,
  color: '#fff',
  background: '#5e6ad2',
  border: 'none',
  padding: '6px 14px',
  borderRadius: 6,
  cursor: 'pointer',
  fontWeight: 600,
}
const ghostLink: React.CSSProperties = {
  fontSize: 12,
  color: '#d0d6e0',
  textDecoration: 'none',
  border: '1px solid rgba(255,255,255,0.1)',
  padding: '6px 12px',
  borderRadius: 6,
  background: 'rgba(255,255,255,0.04)',
}
const h1: React.CSSProperties = {
  fontSize: 34,
  fontWeight: 600,
  letterSpacing: -1,
  margin: '0 0 10px',
}
const sub: React.CSSProperties = {
  color: '#8a8f98',
  fontSize: 15,
  margin: '0 0 32px',
  lineHeight: 1.6,
}
const h2: React.CSSProperties = { fontWeight: 600, margin: '0 0 16px' }
const muted: React.CSSProperties = { color: '#8a8f98', margin: 0 }
const card: React.CSSProperties = {
  padding: 22,
  background: '#141517',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 14,
}
const cardLabel: React.CSSProperties = {
  fontSize: 11,
  color: '#8a8f98',
  textTransform: 'uppercase',
  letterSpacing: 0.5,
}
const labelRow: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 10,
}
const textarea: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 10,
  color: '#f7f8f8',
  fontSize: 15,
  lineHeight: 1.6,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
  resize: 'vertical',
  outline: 'none',
}
const pill: React.CSSProperties = {
  padding: '8px 16px',
  borderRadius: 999,
  fontSize: 13,
  cursor: 'pointer',
  background: 'rgba(255,255,255,0.04)',
  color: '#d0d6e0',
  border: '1px solid rgba(255,255,255,0.1)',
}
const pillActive: React.CSSProperties = {
  background: 'rgba(94,106,210,0.2)',
  borderColor: 'rgba(94,106,210,0.6)',
  color: '#a3adff',
  fontWeight: 600,
}
const pillDisabled: React.CSSProperties = {
  opacity: 0.4,
  cursor: 'not-allowed',
}
const primaryBtn: React.CSSProperties = {
  padding: '12px 20px',
  background: '#5e6ad2',
  color: '#fff',
  border: 'none',
  borderRadius: 10,
  fontSize: 15,
  fontWeight: 600,
  cursor: 'pointer',
}
const copyBtn: React.CSSProperties = {
  fontSize: 12,
  color: '#a3adff',
  background: 'rgba(94,106,210,0.15)',
  border: '1px solid rgba(94,106,210,0.35)',
  borderRadius: 6,
  padding: '5px 12px',
  cursor: 'pointer',
}
const inlineLink: React.CSSProperties = { color: '#a3adff', fontWeight: 600 }
const hintBanner: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 10,
  marginBottom: 16,
  fontSize: 13,
  lineHeight: 1.6,
  color: '#d0d6e0',
  background: 'rgba(94,106,210,0.1)',
  border: '1px solid rgba(94,106,210,0.3)',
}
const code: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  background: 'rgba(255,255,255,0.05)',
  padding: '2px 6px',
  borderRadius: 4,
}
const errorText: React.CSSProperties = {
  color: '#ff6b6b',
  fontSize: 13,
  marginTop: 16,
  marginBottom: 0,
}
