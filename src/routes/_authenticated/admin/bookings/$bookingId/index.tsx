import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { Page } from '@/components/admin/bookings/$bookingId'
import { getAdminBookingByIdFn, getTelegramBotUsernameFn } from '@/lib/booking'
import { hasPermission } from '@/lib/roles'
import { z } from 'zod'
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import { numberArrayParam } from '@/lib/search-params'
import { UserError } from '@/lib/user-error'

const BookingDetailSearchSchema = z.object({
  bookingId: z.coerce.number().optional(),
  equipmentIds: numberArrayParam(),
})

export const Route = createFileRoute(
  '/_authenticated/admin/bookings/$bookingId/'
)({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageBookings')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  validateSearch: BookingDetailSearchSchema,
  loader: async ({ params }) => {
    const bookingId = parseInt(params.bookingId || '0')

    if (!bookingId || Number.isNaN(bookingId)) {
      throw new UserError('Invalid booking ID')
    }

    try {
      const booking = await getAdminBookingByIdFn({ data: { bookingId } })

      if (!booking) {
        throw new UserError('Booking not found')
      }

      return {
        booking,
        telegramBotUsername: await getTelegramBotUsernameFn(),
      }
    } catch (error) {
      console.error('Failed to load booking:', error)
      throw error
    }
  },
})

function RouteComponent() {
  const { booking, telegramBotUsername } = Route.useLoaderData()
  const isLoading = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return (
    <div className="relative">
      {isLoading && <LoadingOverlay />}
      <Page booking={booking} telegramBotUsername={telegramBotUsername} />
    </div>
  )
}
