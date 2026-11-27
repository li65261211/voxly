'use client'

import { useEffect, useState } from 'react'
import { getSupabase, isSupabaseConfigured, type Rewrite, type StyleDNA } from '@/lib/supabase'

const TONE_LABEL: Record<string, string> = {
  my_voice: '✨ 我的声音',
  professional: '专业',
  casual: '口语',
  academic: '学术',
  persuasive: '说服',
  concise: '简洁',
}

// Must match the limit enforced by app/api/rewrite/route.ts.
const DAILY_FREE_LIMIT = 50

export default function Dashboard() {
  const [email, setEmail] = useState<string | null>(null)
  const [credits, setCredits] = useState<number>(0)
  const [dailyUsed, setDailyUsed] = useState<number>(0)
  const [isPro, setIsPro] = useState(false)
  const [styleProfile, setStyleProfile] = useState<StyleDNA | null>(null)
  const [rewrites, setRewrites] = useState<Rewrite[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Style Learning state
  const [isTraining, setIsTraining] = useState(false)
  const [samples, setSamples] = useState<string[]>([
    '大家好，快速同步一下上线进展：今天早上我们已经修复了边缘节点的延迟问题，周五演示应该没问题，如果谁发现超时异常随时跟我说。',
    '很感谢你深挖这个问题。我主要担心的不是前期开发成本，而是用户能不能不用看三遍教程就直观上手。',
  ])
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [styleMsg, setStyleMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  // Live Playground for My Voice
  const [testInput, setTestInput] = useState('我觉得这个功能有点问题，最好尽快修一下，不然客户会不高兴')
  const [testOutput, setTestOutput] = useState<string | null>(null)
  const [isTesting, setIsTesting] = useState(false)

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
        setIsLoading(false)
        return
      }

      setEmail(session.user.email ?? null)
      await Promise.all([
        loadProfile(session.user.id),
        loadRewrites(session.user.id),
        loadDailyUsage(session.user.id),
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载会话失败')
    } finally {
      setIsLoading(false)
    }
  }

  async function loadProfile(userId: string) {
    const { data } = await getSupabase()
      .from('profiles')
      .select('credits, is_pro, style_profile')
      .eq('id', userId)
      .single()

    if (data) {
      setCredits(Number(data.credits ?? 0))
      setIsPro(Boolean(data.is_pro))
      setStyleProfile((data.style_profile as StyleDNA) ?? null)
    }
  }

  async function loadRewrites(userId: string) {
    const { data } = await getSupabase()
      .from('rewrites')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)

    setRewrites((data as Rewrite[]) ?? [])
  }

  // Matches the API's free-tier limit: rewrites inside a rolling 24h window.
  async function loadDailyUsage(userId: string) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count } = await getSupabase()
      .from('rewrites')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', since)

    setDailyUsed(count ?? 0)
  }

  async function signIn() {
    try {
      await getSupabase().auth.signInWithOAuth({ provider: 'google' })
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败')
    }
  }

  async function handleAnalyzeStyle() {
    setStyleMsg(null)
    const validSamples = samples.filter((s) => s.trim().length > 0)
    const totalChars = validSamples.reduce((acc, s) => acc + s.length, 0)

    if (validSamples.length === 0 || totalChars < 50) {
      setStyleMsg({
        type: 'error',
        text: '请提供至少 50 个字符的个人写作内容，以便分析你的风格。',
      })
      return
    }

    setIsAnalyzing(true)
    try {
      const {
        data: { session },
      } = await getSupabase().auth.getSession()

      if (!session?.access_token) {
        throw new Error('请先登录才能分析风格。')
      }

      const res = await fetch('/api/style', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ samples: validSamples }),
      })

      const json = await res.json()
      if (!res.ok) throw new Error(json.error || '风格分析失败')

      setStyleProfile(json.styleProfile)
      setIsTraining(false)
      setStyleMsg({ type: 'success', text: '🎉 风格 DNA 提取成功，已保存！' })
    } catch (err) {
      setStyleMsg({
        type: 'error',
        text: err instanceof Error ? err.message : '分析风格失败',
      })
    } finally {
      setIsAnalyzing(false)
    }
  }

  async function handleResetStyle() {
    if (!confirm('确定要重置你的个人声音档案吗？')) return
    try {
      const {
        data: { session },
      } = await getSupabase().auth.getSession()

      if (!session?.access_token) return

      await fetch('/api/style', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })

      setStyleProfile(null)
      setStyleMsg({ type: 'success', text: '声音档案已重置。' })
    } catch (err) {
      alert(err instanceof Error ? err.message : '重置失败')
    }
  }

  async function handleTestRewrite() {
    if (!testInput.trim()) return
    setIsTesting(true)
    setTestOutput(null)
    try {
      const {
        data: { session },
      } = await getSupabase().auth.getSession()

      if (!session?.access_token) throw new Error('未登录')

      const res = await fetch('/api/rewrite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ text: testInput, tone: 'my_voice' }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '改写失败')
      setTestOutput(data.result)
    } catch (err) {
      alert(err instanceof Error ? err.message : '测试改写失败')
    } finally {
      setIsTesting(false)
    }
  }

  if (isLoading) {
    return (
      <Shell>
        <p style={muted}>加载中…</p>
      </Shell>
    )
  }

  if (!configured) {
    return (
      <Shell>
        <h1 style={h1}>Supabase 尚未配置</h1>
        <p style={muted}>
          请在 <code style={code}>.env.local</code> 里设置{' '}
          <code style={code}>NEXT_PUBLIC_SUPABASE_URL</code> 和{' '}
          <code style={code}>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>，然后重启开发服务器。
        </p>
      </Shell>
    )
  }

  if (!email) {
    return (
      <Shell>
        <h1 style={h1}>欢迎来到 Voxly</h1>
        <p style={muted}>登录后查看你的改写记录和点数。</p>
        <button style={primaryBtn} onClick={signIn}>
          使用 Google 登录
        </button>
        {error && <p style={errorText}>{error}</p>}
      </Shell>
    )
  }

  return (
    <Shell>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 40,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ ...h1, margin: 0, fontSize: 26, letterSpacing: '-0.5px' }}>
            Voxly 控制台
          </h1>
          <p style={{ ...muted, fontSize: 13, marginTop: 4 }}>
            {email} ·{' '}
            {isPro ? (
              <span style={{ color: '#828fff', fontWeight: 600 }}>Pro 会员</span>
            ) : (
              <span>
                今日免费剩余 {Math.max(0, DAILY_FREE_LIMIT - dailyUsed)}/{DAILY_FREE_LIMIT} 次 · 已存 {credits} 点数
              </span>
            )}
          </p>
        </div>
      </header>

      {/* Style Learning / My Voice Section */}
      <section style={{ marginBottom: 44 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h2 style={{ ...h2, fontSize: 20, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              ✨ 风格学习 — 我的声音
            </h2>
            <p style={{ ...muted, fontSize: 13, marginTop: 4 }}>
              训练 Voxly 用你真实的声音写作，而不是千篇一律的 AI 腔调。
            </p>
          </div>
          {styleProfile && !isTraining && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                style={{ ...secondaryBtn, fontSize: 12, padding: '6px 12px' }}
                onClick={() => setIsTraining(true)}
              >
                重新训练
              </button>
              <button
                style={{ ...secondaryBtn, fontSize: 12, padding: '6px 12px', color: '#ff7676' }}
                onClick={handleResetStyle}
              >
                重置
              </button>
            </div>
          )}
        </div>

        {styleMsg && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              marginBottom: 16,
              fontSize: 13,
              background: styleMsg.type === 'error' ? 'rgba(255,107,107,0.1)' : 'rgba(94,106,210,0.15)',
              border: `1px solid ${styleMsg.type === 'error' ? 'rgba(255,107,107,0.3)' : 'rgba(94,106,210,0.35)'}`,
              color: styleMsg.type === 'error' ? '#ff9d9d' : '#a3adff',
            }}
          >
            {styleMsg.text}
          </div>
        )}

        {styleProfile && !isTraining ? (
          <div style={{ ...card, borderColor: 'rgba(94,106,210,0.35)', background: 'linear-gradient(180deg, #15161c 0%, #101114 100%)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ fontSize: 16, fontWeight: 600, color: '#f7f8f8' }}>
                🏷️ 角色：<span style={{ color: '#828fff' }}>{styleProfile.voice_name}</span>
              </span>
              <span style={{ fontSize: 11, color: '#62666d' }}>
                分析于 {new Date(styleProfile.analyzed_at).toLocaleDateString('zh-CN')}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 20 }}>
              <div style={dnaChip}>
                <div style={dnaLabel}>节奏与行文</div>
                <div style={dnaValue}>{styleProfile.cadence}</div>
              </div>
              <div style={dnaChip}>
                <div style={dnaLabel}>正式程度与语气</div>
                <div style={dnaValue}>{styleProfile.formality}</div>
              </div>
              <div style={dnaChip}>
                <div style={dnaLabel}>词汇水平</div>
                <div style={dnaValue}>{styleProfile.vocabulary_level}</div>
              </div>
              <div style={dnaChip}>
                <div style={dnaLabel}>标志性习惯</div>
                <div style={dnaValue}>{styleProfile.signature_habits}</div>
              </div>
            </div>

            {styleProfile.forbidden_words?.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={cardLabel}>严格禁用的 AI 陈词滥调</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {styleProfile.forbidden_words.map((w) => (
                    <span
                      key={w}
                      style={{
                        fontSize: 11,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        padding: '3px 8px',
                        borderRadius: 4,
                        color: '#ff9d9d',
                      }}
                    >
                      ✕ {w}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Live My Voice Test */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 16 }}>
              <div style={cardLabel}>实时测试：用我的声音改写</div>
              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <input
                  type="text"
                  value={testInput}
                  onChange={(e) => setTestInput(e.target.value)}
                  placeholder="输入或粘贴一句草稿，测试你的声音…"
                  style={textInput}
                />
                <button
                  style={{ ...primaryBtn, marginTop: 0, whiteSpace: 'nowrap', padding: '8px 16px', fontSize: 13 }}
                  disabled={isTesting}
                  onClick={handleTestRewrite}
                >
                  {isTesting ? '改写中…' : '测试改写'}
                </button>
              </div>

              {testOutput && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(94,106,210,0.1)',
                    border: '1px solid rgba(94,106,210,0.25)',
                  }}
                >
                  <div style={{ fontSize: 11, color: '#828fff', fontWeight: 600, marginBottom: 4 }}>
                    用你的声音改写后：
                  </div>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: '#f7f8f8' }}>
                    {testOutput}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ ...card, borderColor: 'rgba(94,106,210,0.3)' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600 }}>
              {styleProfile ? '更新你的写作样本' : '教 Voxly 学习你的写法'}
            </h3>
            <p style={{ ...muted, fontSize: 13, marginBottom: 18 }}>
              粘贴 2-3 段简短的写作样本（过去的邮件、微信消息、朋友圈帖子或笔记）。语言模型会反向推导出你独特的节奏、词汇和习惯。
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {samples.map((sample, idx) => (
                <div key={idx}>
                  <div style={{ ...cardLabel, display: 'flex', justifyContent: 'space-between' }}>
                    <span>写作样本 #{idx + 1}</span>
                    {samples.length > 1 && (
                      <button
                        style={{ background: 'none', border: 'none', color: '#8a8f98', cursor: 'pointer', fontSize: 11 }}
                        onClick={() => setSamples(samples.filter((_, i) => i !== idx))}
                      >
                        删除
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    style={textarea}
                    value={sample}
                    onChange={(e) => {
                      const copy = [...samples]
                      copy[idx] = e.target.value
                      setSamples(copy)
                    }}
                    placeholder={
                      idx === 0
                        ? '例如：能体现你平时沟通语气的工作邮件或消息…'
                        : idx === 1
                        ? '例如：你写过的朋友圈、感想或笔记…'
                        : '例如：另一段你写的文字…'
                    }
                  />
                </div>
              ))}

              {samples.length < 4 && (
                <button
                  style={{ ...secondaryBtn, width: 'fit-content', fontSize: 12, padding: '6px 12px' }}
                  onClick={() => setSamples([...samples, ''])}
                >
                  + 添加一段样本
                </button>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button
                  style={{ ...primaryBtn, marginTop: 0 }}
                  disabled={isAnalyzing}
                  onClick={handleAnalyzeStyle}
                >
                  {isAnalyzing ? '正在提取风格 DNA…' : '✨ 提取并保存我的声音'}
                </button>
                {styleProfile && (
                  <button
                    style={{ ...secondaryBtn, marginTop: 0 }}
                    onClick={() => setIsTraining(false)}
                  >
                    取消
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Recent rewrites */}
      <section style={{ marginBottom: 48 }}>
        <h2 style={{ ...h2, fontSize: 20 }}>最近的改写</h2>
        {rewrites.length === 0 ? (
          <p style={muted}>
            这里还是空的。{' '}
            <a href="/tool" style={{ color: '#a3adff' }}>
              去工具页
            </a>{' '}
            改写你的第一段文字。
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {rewrites.map((rewrite) => (
              <article key={rewrite.id} style={card}>
                <div style={cardMeta}>
                  {TONE_LABEL[rewrite.tone] ?? rewrite.tone} ·{' '}
                  {new Date(rewrite.created_at).toLocaleDateString('zh-CN')}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                    gap: 24,
                  }}
                >
                  <div>
                    <div style={cardLabel}>原文</div>
                    <p style={{ ...body, color: '#d0d6e0' }}>{rewrite.original_text}</p>
                  </div>
                  <div>
                    <div style={cardLabel}>改写结果</div>
                    <p style={body}>{rewrite.rewritten_text}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {!isPro && (
        <section>
          <h2 style={{ ...h2, fontSize: 20 }}>升级到 Pro</h2>
          <div style={{ ...card, maxWidth: 420, borderColor: 'rgba(94,106,210,0.3)' }}>
            <div style={{ fontSize: 32, fontWeight: 600, marginBottom: 16 }}>
              $19 <span style={{ fontSize: 16, color: '#8a8f98' }}>一次性付费</span>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 24px', ...body }}>
              {[
                '无限次改写',
                '风格学习——教 Voxly 学你的声音',
                '改写历史与收藏',
                '键盘快捷键',
                '优先支持',
              ].map((feature) => (
                <li key={feature} style={{ padding: '6px 0', color: '#d0d6e0' }}>
                  <span style={{ color: '#5e6ad2', marginRight: 10 }}>✓</span>
                  {feature}
                </li>
              ))}
            </ul>
            <button style={{ ...primaryBtn, width: '100%', marginTop: 0 }}>
              立即升级
            </button>
            <p style={{ ...muted, fontSize: 12, marginTop: 12, marginBottom: 0 }}>
              Stripe 支付将在第二阶段上线。
            </p>
          </div>
        </section>
      )}
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#08090a',
        color: '#f7f8f8',
        padding: 48,
        fontFamily:
          'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div style={{ maxWidth: 880, margin: '0 auto' }}>{children}</div>
    </main>
  )
}

const h1: React.CSSProperties = { fontSize: 32, fontWeight: 600, margin: '0 0 12px' }
const h2: React.CSSProperties = { fontWeight: 600, margin: '0 0 16px' }
const muted: React.CSSProperties = { color: '#8a8f98', margin: 0 }
const body: React.CSSProperties = {
  fontSize: 14,
  lineHeight: 1.6,
  color: '#f7f8f8',
  margin: 0,
}
const code: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 13,
  background: 'rgba(255,255,255,0.05)',
  padding: '2px 6px',
  borderRadius: 4,
}
const primaryBtn: React.CSSProperties = {
  padding: '10px 20px',
  background: '#5e6ad2',
  color: '#fff',
  border: 'none',
  borderRadius: 8,
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
  transition: 'background 0.15s ease',
}
const secondaryBtn: React.CSSProperties = {
  padding: '10px 18px',
  background: 'rgba(255,255,255,0.05)',
  color: '#d0d6e0',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  fontSize: 13,
  cursor: 'pointer',
}
const textInput: React.CSSProperties = {
  flex: 1,
  padding: '9px 12px',
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  color: '#f7f8f8',
  fontSize: 13,
  outline: 'none',
}
const textarea: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 8,
  color: '#f7f8f8',
  fontSize: 13,
  lineHeight: 1.5,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
  resize: 'vertical',
  outline: 'none',
}
const card: React.CSSProperties = {
  padding: 22,
  background: '#141517',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 14,
}
const cardMeta: React.CSSProperties = {
  fontSize: 12,
  color: '#62666d',
  marginBottom: 12,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
}
const cardLabel: React.CSSProperties = {
  fontSize: 11,
  color: '#8a8f98',
  marginBottom: 6,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
}
const dnaChip: React.CSSProperties = {
  padding: '12px 14px',
  background: 'rgba(255,255,255,0.02)',
  border: '1px solid rgba(255,255,255,0.06)',
  borderRadius: 10,
}
const dnaLabel: React.CSSProperties = {
  fontSize: 11,
  color: '#828fff',
  fontWeight: 600,
  marginBottom: 4,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
}
const dnaValue: React.CSSProperties = {
  fontSize: 12,
  color: '#d0d6e0',
  lineHeight: 1.5,
}
const errorText: React.CSSProperties = { color: '#ff6b6b', fontSize: 13, marginTop: 16 }
