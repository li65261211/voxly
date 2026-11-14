import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Keeps the Supabase project from being auto-paused due to inactivity.
// Triggered once a day by Vercel Cron (see vercel.json). Read-only.
//
// v2 (2026-11-14): one invocation now runs a head-count read against all
// four existing tables (profiles, rewrites, style_profiles, anon_usage)
// instead of a single anon_usage SELECT, after Supabase's 2026-10-24 and
// 2026-11-09 inactivity warnings suggested the single daily query did not
// count as "enough activity". No new table is created, so the 2026-10-30
// rule (new public-schema tables get no Data API access by default) does
// not apply. The CRON_SECRET check below is unchanged from v1.
export const maxDuration = 30

function getEnv() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) return null
  return { supabaseUrl, serviceRoleKey }
}

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  // If CRON_SECRET is not configured yet, allow the ping (cron still works).
  // Once set, Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
  // automatically on every cron request.
  if (!secret) return true
  return request.headers.get('authorization') === `Bearer ${secret}`
}

const TABLES = ['profiles', 'rewrites', 'style_profiles', 'anon_usage'] as const

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const env = getEnv()
  if (!env) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
  }
  const supabase = createClient(env.supabaseUrl, env.serviceRoleKey)
  const results = await Promise.all(
    TABLES.map(async (table) => {
      const { error } = await supabase
        .from(table)
        .select('*', { count: 'exact', head: true })
      return { table, ok: !error }
    }),
  )
  const failed = results.filter((r) => !r.ok)
  if (failed.length > 0) {
    console.error('Keepalive DB ping failed for tables:', failed.map((r) => r.table))
    return NextResponse.json(
      { error: 'DB ping failed', failed: failed.map((r) => r.table) },
      { status: 500 },
    )
  }
  return NextResponse.json({
    status: 'ok',
    tables: results.map((r) => r.table),
    timestamp: new Date().toISOString(),
  })
}
