import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { useLocation } from '@tanstack/react-router'
import { UploadProgressWidget } from '@/components/root/components/upload-progress-widget'
import { ThemeToggle } from '@/components/shared/theme-toggle'

export function SiteHeader() {
  const location = useLocation()
  const pathname = location.pathname

  const pageName = getPageName(pathname)

  return (
    <header className="sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mx-2 data-[orientation=vertical]:h-4"
        />
        <h1 className="text-base font-medium">{pageName}</h1>
        <div className="ml-auto flex items-center gap-2">
          <UploadProgressWidget />
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}

function getPageName(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean)

  if (
    segments.length === 0 ||
    (segments.length === 1 && segments[0] === 'equipment')
  ) {
    return 'Equipment'
  }

  const section = segments[0]

  switch (section) {
    case 'bookings':
      if (segments.length === 1) return 'My Bookings'
      if (segments[1] === 'new') return 'New Booking'
      if (segments[1] === 'edit') return 'Edit Booking'
      return 'Booking Details'

    case 'equipment':
      if (segments.length === 1) return 'Equipment'
      return 'Equipment Details'

    case 'admin':
      if (segments.length === 1) return 'Admin'
      if (segments[1] === 'dashboard') return 'Admin Dashboard'
      if (segments[1] === 'members') return 'Club Members'
      if (segments[1] === 'equipment') return 'Equipment'
      if (segments[1] === 'albums') return 'Album Management'
      if (segments[1] === 'bookings') return 'Booking Oversight'
      if (segments[1] === 'storage') return 'Storage'
      if (segments[1] === 'settings') return 'Admin Settings'
      return 'Admin'

    case 'account':
      return 'My Account'

    case 'requests':
      return 'All Requests'

    case 'my-requests':
    case 'assignments':
      return 'My Requests'

    case 'albums':
      return 'Public Albums'

    case 'my-albums':
      return 'My Albums'

    case 'favorites':
      return 'My Favorites'

    case 'dashboard':
      return 'Dashboard'

    default:
      return section.charAt(0).toUpperCase() + section.slice(1)
  }
}
