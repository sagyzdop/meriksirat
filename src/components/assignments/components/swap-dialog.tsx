import * as React from 'react'
import { ArrowUpDown, Check, Search, X } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { filterAndSortSwapCandidates } from '@/lib/requests/list-filters'
import type {
  AssignmentSummary,
  SwapCandidate,
  SwapCandidateSort,
} from '@/lib/requests/types'
import { cn } from '@/lib/utils'

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function resolveAvatarSrc(image?: string | null): string | undefined {
  if (!image) return undefined
  if (image.startsWith('http') || image.startsWith('/')) return image
  return `/api/images/${image}`
}

interface SwapDialogProps {
  assignment: AssignmentSummary | null
  candidates: SwapCandidate[]
  selectedCandidateId: string
  onSelectCandidate: (value: string) => void
  onClose: () => void
  onConfirm: () => void
  isPending: boolean
}

export function SwapDialog({
  assignment,
  candidates,
  selectedCandidateId,
  onSelectCandidate,
  onClose,
  onConfirm,
  isPending,
}: SwapDialogProps) {
  const [search, setSearch] = React.useState('')
  const [sortBy, setSortBy] = React.useState<SwapCandidateSort>('name-asc')

  React.useEffect(() => {
    if (assignment === null) {
      setSearch('')
      setSortBy('name-asc')
    }
  }, [assignment])

  const filteredCandidates = React.useMemo(
    () =>
      filterAndSortSwapCandidates(candidates, {
        search,
        sortBy,
        assignedUserIds: assignment?.assignedUserIds,
      }),
    [candidates, search, sortBy, assignment?.assignedUserIds]
  )

  const selectedCandidate = React.useMemo(
    () => candidates.find((c) => c.id === selectedCandidateId) ?? null,
    [candidates, selectedCandidateId]
  )

  const eligibleTotal = React.useMemo(() => {
    const assignedSet = new Set(assignment?.assignedUserIds ?? [])
    return candidates.filter((c) => !assignedSet.has(c.id)).length
  }, [candidates, assignment?.assignedUserIds])

  return (
    <Dialog
      open={assignment !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Swap photographer</DialogTitle>
          <DialogDescription>
            {assignment
              ? `Offer your assignment for Request #${assignment.requestId} (${assignment.eventName}) to another active club member.`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or @username..."
                className="h-9 pr-8 pl-8"
                autoComplete="off"
                spellCheck={false}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear member search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            <Select
              value={sortBy}
              onValueChange={(value) => setSortBy(value as SwapCandidateSort)}
            >
              <SelectTrigger className="h-9 w-full sm:w-[170px]">
                <ArrowUpDown className="mr-1.5 size-3.5 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name-asc">Name (A–Z)</SelectItem>
                <SelectItem value="name-desc">Name (Z–A)</SelectItem>
                <SelectItem value="handle-asc">Handle (A–Z)</SelectItem>
                <SelectItem value="fewest-active">Fewest active</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Showing {filteredCandidates.length} of {candidates.length} active
              members ({eligibleTotal} eligible)
            </span>
            {selectedCandidate && (
              <span className="truncate font-medium text-foreground">
                Selected: {selectedCandidate.displayName}
              </span>
            )}
          </div>

          <div
            role="listbox"
            aria-label="Club members"
            className="max-h-[280px] divide-y overflow-y-auto rounded-md border"
          >
            {filteredCandidates.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                {search.trim()
                  ? `No active members match "${search.trim()}".`
                  : 'No eligible club members available.'}
              </div>
            ) : (
              filteredCandidates.map((member) => {
                const isSelected = member.id === selectedCandidateId
                const showHandle =
                  member.handle.toLowerCase() !==
                  member.displayName.toLowerCase()

                return (
                  <button
                    key={member.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={member.alreadyAssigned}
                    onClick={() => onSelectCandidate(member.id)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors',
                      member.alreadyAssigned
                        ? 'cursor-not-allowed opacity-50'
                        : 'cursor-pointer hover:bg-muted/60',
                      isSelected && 'bg-accent text-accent-foreground'
                    )}
                  >
                    <Avatar className="size-7 shrink-0">
                      <AvatarImage
                        src={resolveAvatarSrc(member.image)}
                        alt={member.displayName}
                      />
                      <AvatarFallback className="text-[11px]">
                        {getInitials(member.displayName)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {member.displayName}
                      </div>
                      {showHandle && (
                        <div className="truncate text-xs text-muted-foreground">
                          {member.handle}
                        </div>
                      )}
                    </div>

                    {member.alreadyAssigned ? (
                      <Badge variant="secondary" className="shrink-0 text-xs">
                        Assigned
                      </Badge>
                    ) : (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {member.activeAssignmentCount} active
                      </span>
                    )}

                    <div className="flex w-4 shrink-0 items-center justify-center">
                      {isSelected && <Check className="size-4 text-primary" />}
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={!selectedCandidateId || isPending}
          >
            {isPending ? 'Sending...' : 'Send swap offer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
