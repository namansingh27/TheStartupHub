import JobBoard from './components/JobBoard'
import { queryJobs } from '@/lib/jobs'

export const revalidate = 3600

export default async function Home() {
  // Only the first page is rendered into the HTML; the board fetches the rest
  // from /api/jobs. If this throws, Next.js keeps serving the last good page.
  const initial = await queryJobs()
  return <JobBoard initial={initial} />
}
