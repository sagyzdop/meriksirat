import * as React from 'react'
import { SearchInput } from '@/components/shared/search-input'
import { UserAvatar } from '@/components/shared/user-avatar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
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

interface SwapDialogProps {
  assignment: AssignmentSummary | null
  candidates: SwapCandidate[]
  selectedCandidateId: string
  onSelectCandidate: (value: string) => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
  onConfirm: () => void
  isPending: boolean
}

export function SwapDialog({
  assignment,
  candidates,
  selectedCandidateId,
  onSelectCandidate,
  onClose,
  onCloseAutoFocus,
  onConfirm,
  isPending,
}: SwapDialogProps) {
  const candidateIdPrefix = React.useId()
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

  return (
    <Dialog
      open={assignment !== null}
      onOpenChange={(open) => !open && !isPending && onClose()}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        showCloseButton={!isPending}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="text-left">
          <DialogTitle>Swap photographer</DialogTitle>
          <DialogDescription>{assignment?.eventName}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Find a club member…"
              className="h-9 min-w-0 flex-1"
              delay={0}
              ariaLabel="Search by name or username"
            />
            <Select
              value={sortBy}
              onValueChange={(value) => setSortBy(value as SwapCandidateSort)}
            >
              <SelectTrigger
                className="h-9 w-full sm:w-[145px]"
                aria-label="Sort members"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name-asc">Name (A–Z)</SelectItem>
                <SelectItem value="name-desc">Name (Z–A)</SelectItem>
                <SelectItem value="handle-asc">Handle (A–Z)</SelectItem>
                <SelectItem value="fewest-active">Fewest active</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {filteredCandidates.length ? (
            <RadioGroup
              aria-label="New photographer"
              className="max-h-[min(40dvh,17.5rem)] divide-y overflow-y-auto border-y p-1 gap-0"
              value={selectedCandidateId}
              onValueChange={onSelectCandidate}
              disabled={isPending}
            >
              {filteredCandidates.map((member) => {
                const id = `${candidateIdPrefix}-${member.id}`
                const showHandle =
                  member.handle.toLowerCase() !==
                  member.displayName.toLowerCase()

                return (
                  <div
                    key={member.id}
                    className={cn(
                      'flex items-center gap-3 px-2 focus-within:bg-muted/50',
                      member.alreadyAssigned
                        ? 'text-muted-foreground'
                        : 'hover:bg-muted/50'
                    )}
                  >
                    <RadioGroupItem
                      id={id}
                      value={member.id}
                      disabled={member.alreadyAssigned || isPending}
                    />
                    <Label
                      htmlFor={id}
                      className={cn(
                        'flex min-w-0 flex-1 items-center gap-2 py-2.5',
                        !member.alreadyAssigned &&
                          !isPending &&
                          'cursor-pointer'
                      )}
                    >
                      <UserAvatar
                        image={member.image}
                        name={member.displayName}
                        className="size-7 shrink-0 text-[11px]"
                      />
                      <span className="min-w-0 flex-1 space-y-0.5 [overflow-wrap:anywhere]">
                        <span className="block">{member.displayName}</span>
                        {showHandle && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {member.handle}
                          </span>
                        )}
                      </span>
                      <span className="max-w-25 text-right text-xs font-normal tabular-nums text-muted-foreground">
                        {member.alreadyAssigned
                          ? 'Already on request'
                          : `${member.activeAssignmentCount} active`}
                      </span>
                    </Label>
                  </div>
                )
              })}
            </RadioGroup>
          ) : (
            <p role="status" className="py-4 text-sm text-muted-foreground">
              {search
                ? 'No matching members.'
                : 'No active club members available.'}
            </p>
          )}
          {selectedCandidate &&
            !filteredCandidates.some(
              (member) => member.id === selectedCandidateId
            ) && (
              <p className="text-sm text-muted-foreground">
                Selected: {selectedCandidate.displayName}
              </p>
            )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={!selectedCandidateId || isPending}
          >
            {isPending ? 'Sending…' : 'Send swap offer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
