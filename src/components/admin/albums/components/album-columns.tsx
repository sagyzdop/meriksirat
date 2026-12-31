import { Link } from '@tanstack/react-router'
import { MoreHorizontal } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DataTableColumnHeader } from '@/components/shared/data-table/data-table-column-header'
import { AlbumReviewBadge } from '@/components/albums/album-review-badge'
import { AlbumStatusBadge } from '@/components/albums/album-status-badge'
import { AlbumStorageBadge } from '@/components/albums/album-storage-badge'
import { Badge } from '@/components/ui/badge'
import { formatBytes, formatUtcDate } from '@/lib/format'
import type { AdminAlbumRow } from '@/lib/albums/types'
import type { OnBulkAction } from './album-table-types'

interface AlbumColumnsOptions {
  onBulkAction?: OnBulkAction
  canManageAlbums?: boolean
  canManageStorage?: boolean
}

export function AlbumStorageCell({ album }: { album: AdminAlbumRow }) {
  if (album.storage.holder === 'none') {
    return <Badge variant="outline">Unknown</Badge>
  }
  return <AlbumStorageBadge storage={album.storage} />
}

export const createAlbumColumns = ({
  onBulkAction,
  canManageAlbums = false,
  canManageStorage = false,
}: AlbumColumnsOptions = {}): ColumnDef<AdminAlbumRow>[] => [
  {
    id: 'select',
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && 'indeterminate')
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    id: 'title',
    accessorKey: 'title',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Title" />
    ),
    cell: ({ row }) => (
      <div className="max-w-[240px]">
        <Link
          to="/admin/albums/$albumId"
          params={{ albumId: row.original.id }}
          className="block truncate font-medium hover:underline"
          title={row.original.title}
        >
          {row.original.title}
        </Link>
        {row.original.description && (
          <span
            className="block truncate text-sm text-muted-foreground"
            title={row.original.description}
          >
            {row.original.description}
          </span>
        )}
      </div>
    ),
  },
  {
    id: 'event',
    accessorKey: 'event',
    header: () => <span>Event</span>,
    cell: ({ row }) => (
      <span className="block max-w-[180px] truncate">
        {row.original.event || '—'}
      </span>
    ),
    enableSorting: false,
  },
  {
    id: 'eventDate',
    accessorKey: 'eventDate',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Event date" />
    ),
    cell: ({ row }) => formatUtcDate(row.original.eventDate),
  },
  {
    id: 'owner',
    header: () => <span>Owner</span>,
    cell: ({ row }) => (
      <span title={row.original.ownerEmail ?? undefined}>
        {row.original.ownerName ?? 'Unknown'}
      </span>
    ),
    enableSorting: false,
  },
  {
    id: 'photoCount',
    accessorKey: 'photoCount',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Photos" />
    ),
    cell: ({ row }) => (
      <span className="tabular-nums">{row.original.photoCount}</span>
    ),
  },
  {
    id: 'photoBytes',
    accessorKey: 'photoBytes',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Size" />
    ),
    cell: ({ row }) => (
      <span className="tabular-nums">
        {formatBytes(row.original.photoBytes)}
      </span>
    ),
  },
  {
    id: 'review',
    header: () => <span>Review</span>,
    cell: ({ row }) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <AlbumReviewBadge status={row.original.reviewStatus} />
        {row.original.reviewStatus === 'approved' &&
          !row.original.publicationDecidedAt && (
            <Badge variant="outline" className="text-xs">
              Awaiting Internal
            </Badge>
          )}
        {row.original.reviewStatus === 'approved' &&
          !!row.original.publicationDecidedAt &&
          !row.original.listed && (
            <Badge variant="outline" className="text-xs">
              Unlisted
            </Badge>
          )}
        {row.original.postedAt && (
          <Badge variant="secondary" className="text-xs">
            Posted
          </Badge>
        )}
      </div>
    ),
    enableSorting: false,
  },
  {
    id: 'status',
    header: () => <span>Status</span>,
    cell: ({ row }) => <AlbumStatusBadge status={row.original.status} />,
    enableSorting: false,
  },
  {
    id: 'storage',
    header: () => <span>Storage</span>,
    cell: ({ row }) => <AlbumStorageCell album={row.original} />,
    enableSorting: false,
  },
  {
    id: 'createdAt',
    accessorKey: 'createdAt',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title="Created" />
    ),
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {formatUtcDate(row.original.createdAt)}
      </span>
    ),
  },
  {
    id: 'actions',
    cell: ({ row }) => {
      const album = row.original
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Album actions"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link to="/admin/albums/$albumId" params={{ albumId: album.id }}>
                View details
              </Link>
            </DropdownMenuItem>
            {(canManageStorage || canManageAlbums) && <DropdownMenuSeparator />}
            {canManageStorage && album.storage.holder === 'flamekeeper' && (
              <DropdownMenuItem
                onSelect={() => onBulkAction?.('move-to-buffer', [album])}
              >
                Move to Buffer
              </DropdownMenuItem>
            )}
            {canManageStorage && album.storage.holder === 'buffer' && (
              <DropdownMenuItem
                onSelect={() => onBulkAction?.('move-to-flamekeeper', [album])}
              >
                Move to Flamekeepers
              </DropdownMenuItem>
            )}
            {canManageAlbums &&
              (album.scheduledDeletionAt ? (
                <DropdownMenuItem
                  onSelect={() => onBulkAction?.('cancel-deletion', [album])}
                >
                  Cancel deletion
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => onBulkAction?.('schedule-deletion', [album])}
                >
                  Schedule for deletion
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    },
    enableSorting: false,
    enableHiding: false,
  },
]
