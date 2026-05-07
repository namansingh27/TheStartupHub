import { createClient } from '@supabase/supabase-js'
import JobBoard from './components/JobBoard'

export const revalidate = 3600

const BATCH = 1000

async function fetchAllJobs(supabase) {
  const all = []
  let from = 0

  while (true) {
    const { data, error } = await supabase
      .from('jobs')
      .select('*, companies(name, stage, is_yc, logo_url, batch)')
      .neq('title', 'General Application')
      .order('posted_at', { ascending: false })
      .range(from, from + BATCH - 1)

    if (error || !data || data.length === 0) break
    all.push(...data)
    console.log(`[page] fetched batch from=${from}, got ${data.length}, total so far=${all.length}`)
    if (data.length < BATCH) break
    from += BATCH
  }

  return all
}

export default async function Home() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )

  const [{ count }, jobs] = await Promise.all([
    supabase.from('jobs').select('*', { count: 'exact', head: true })
      .neq('title', 'General Application'),
    fetchAllJobs(supabase),
  ])

  console.log(`[page] total jobs fetched: ${jobs.length}, db count: ${count}`)

  return <JobBoard jobs={jobs} />
}
