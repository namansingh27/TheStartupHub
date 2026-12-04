import { NextResponse } from 'next/server'
import { parseFilters, queryJobs } from '@/lib/jobs'

// GET /api/jobs?search=&category=&type=&location=&stage=&days=&from=&to=&page=
// Returns one page of filtered jobs plus counts.
export async function GET(request) {
  try {
    const result = await queryJobs(parseFilters(request.nextUrl.searchParams))
    return NextResponse.json(result, {
      // Let Vercel's CDN reuse identical queries for 5 min, and serve stale while refreshing.
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' },
    })
  } catch (err) {
    console.error('[api/jobs]', err.message)
    return NextResponse.json({ error: 'Failed to load jobs' }, { status: 502 })
  }
}
