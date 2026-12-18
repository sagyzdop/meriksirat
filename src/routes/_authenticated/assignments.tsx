import { createFileRoute } from '@tanstack/react-router'
import { assignmentQueries } from '@/lib/requests/queries'
import { Page } from '@/components/assignments'

export const Route = createFileRoute('/_authenticated/assignments')({
  loader: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData(assignmentQueries.mine())
    } catch (error) {
      console.error('Failed to load assignments:', error)
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  return <Page />
}
