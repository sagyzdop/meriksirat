import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  Calendar,
  Clock,
  Gift,
  MapPin,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { errorMessage } from '@/lib/utils'
import { formatDate } from '@/lib/format'
import {
  cancelSwapFn,
  proposeSwapFn,
  respondSwapFn,
} from '@/lib/requests/functions'
import { assignmentQueries } from '@/lib/requests/queries'
import { REQUEST_STATUS_LABELS } from '@/lib/requests/status'
import type { AssignmentSummary, SwapCandidate } from '@/lib/requests/types'

function statusBadgeVariant(
  status: AssignmentSummary['status']
): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'assigned') return 'default'
  if (status === 'cancelled') return 'destructive'
  return 'secondary'
}

export function Page() {
  const queryClient = useQueryClient()
  const { data, isLoading, error } = useQuery(assignmentQueries.mine())

  const [swapTargetAssignment, setSwapTargetAssignment] =
    React.useState<AssignmentSummary | null>(null)
  const [selectedCandidateId, setSelectedCandidateId] = React.useState('')

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['assignments'] })

  const proposeMutation = useMutation({
    mutationFn: (input: { assignmentId: number; targetUserId: string }) =>
      proposeSwapFn({ data: input }),
    onSuccess: async (res) => {
      toast.success(res.message)
      setSwapTargetAssignment(null)
      setSelectedCandidateId('')
      await invalidate()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not send swap request.'))
    },
  })

  const cancelSwapMutation = useMutation({
    mutationFn: (assignmentId: number) =>
      cancelSwapFn({ data: { assignmentId } }),
    onSuccess: async (res) => {
      toast.success(res.message)
      await invalidate()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not cancel swap request.'))
    },
  })

  const respondSwapMutation = useMutation({
    mutationFn: (input: { assignmentId: number; accept: boolean }) =>
      respondSwapFn({ data: input }),
    onSuccess: async (res) => {
      toast.success(res.message)
      await invalidate()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not respond to swap request.'))
    },
  })

  const active = data?.active ?? []
  const history = data?.history ?? []
  const incomingSwaps = data?.incomingSwaps ?? []
  const swapCandidates = data?.swapCandidates ?? []

  return (
    <PageContainer>
      <PageHeader
        title="My Assignments"
        description="Track photography requests you have taken and coordinate photographer swaps."
      />

      {error && (
        <Card className="mb-6 border-destructive/50">
          <CardContent className="py-4 text-sm text-destructive">
            {errorMessage(error, 'Failed to load assignments.')}
          </CardContent>
        </Card>
      )}

      {incomingSwaps.length > 0 && (
        <div className="mb-6 space-y-3">
          <h2 className="text-lg font-semibold">Incoming swap offers</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {incomingSwaps.map((offer) => (
              <Card key={offer.assignmentId} className="border-primary/40">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        Request #{offer.requestId} — {offer.eventName}
                      </CardTitle>
                      <CardDescription>
                        {offer.organization} · Offered by {offer.requesterName}{' '}
                        ({offer.requesterHandle})
                      </CardDescription>
                    </div>
                    <Badge variant="outline">Swap offer</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="space-y-1 text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Calendar className="size-4 shrink-0" />
                      <span>
                        {formatDate(offer.eventDate)} | {offer.eventTime}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="size-4 shrink-0" />
                      <span>{offer.location}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="size-4 shrink-0" />
                      <span>
                        Deadline: {formatDate(offer.effectiveDeadline)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      disabled={respondSwapMutation.isPending}
                      onClick={() =>
                        respondSwapMutation.mutate({
                          assignmentId: offer.assignmentId,
                          accept: true,
                        })
                      }
                    >
                      Accept swap
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={respondSwapMutation.isPending}
                      onClick={() =>
                        respondSwapMutation.mutate({
                          assignmentId: offer.assignmentId,
                          accept: false,
                        })
                      }
                    >
                      Decline
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Tabs defaultValue="active" className="w-full">
        <TabsList>
          <TabsTrigger value="active">Active ({active.length})</TabsTrigger>
          <TabsTrigger value="history">History ({history.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="mt-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">
              Loading assignments…
            </p>
          ) : active.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                You have no active photography assignments. Press{' '}
                <span className="font-medium text-foreground">Take</span> on a
                request card in the Telegram applications group to claim one.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {active.map((item) => (
                <AssignmentCard
                  key={item.id}
                  item={item}
                  onOpenSwap={() => {
                    setSwapTargetAssignment(item)
                    setSelectedCandidateId('')
                  }}
                  onCancelSwap={() => cancelSwapMutation.mutate(item.id)}
                  cancelPending={cancelSwapMutation.isPending}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          {history.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No past, replaced, or cancelled assignments yet.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {history.map((item) => (
                <AssignmentCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <SwapDialog
        assignment={swapTargetAssignment}
        candidates={swapCandidates}
        selectedCandidateId={selectedCandidateId}
        onSelectCandidate={setSelectedCandidateId}
        onClose={() => {
          setSwapTargetAssignment(null)
          setSelectedCandidateId('')
        }}
        onConfirm={() => {
          if (!swapTargetAssignment || !selectedCandidateId) return
          proposeMutation.mutate({
            assignmentId: swapTargetAssignment.id,
            targetUserId: selectedCandidateId,
          })
        }}
        isPending={proposeMutation.isPending}
      />
    </PageContainer>
  )
}

function AssignmentCard({
  item,
  onOpenSwap,
  onCancelSwap,
  cancelPending,
}: {
  item: AssignmentSummary
  onOpenSwap?: () => void
  onCancelSwap?: () => void
  cancelPending?: boolean
}) {
  const isActive =
    item.status === 'assigned' && item.requestStatus !== 'cancelled'

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base">
              Request #{item.requestId} — {item.eventName}
            </CardTitle>
            <CardDescription>{item.organization}</CardDescription>
          </div>
          <Badge variant={statusBadgeVariant(item.status)}>
            {item.status === 'assigned'
              ? REQUEST_STATUS_LABELS[item.requestStatus]
              : item.status === 'replaced'
                ? 'Replaced'
                : 'Cancelled'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="space-y-1.5 text-muted-foreground">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 shrink-0" />
            <span>
              {formatDate(item.eventDate)} | {item.eventTime}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0" />
            <span>{item.location}</span>
          </div>
          <div className="flex items-center gap-2">
            <Gift className="size-4 shrink-0" />
            <span>{item.reward}</span>
          </div>
          <div className="flex items-center gap-2">
            <Users className="size-4 shrink-0" />
            <span>
              {item.assignedPhotographers.length}/{item.photographersNeeded}{' '}
              assigned
              {item.assignedPhotographers.length > 0
                ? ` (${item.assignedPhotographers.join(', ')})`
                : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="size-4 shrink-0" />
            <span>Deadline: {formatDate(item.effectiveDeadline)}</span>
          </div>
        </div>

        {isActive && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            {item.pendingSwapTarget ? (
              <>
                <span className="text-xs text-muted-foreground">
                  Swap pending with{' '}
                  <span className="font-medium text-foreground">
                    {item.pendingSwapTarget.displayName} (
                    {item.pendingSwapTarget.handle})
                  </span>
                </span>
                {onCancelSwap && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cancelPending}
                    onClick={onCancelSwap}
                  >
                    <X className="mr-1.5 size-3.5" />
                    Cancel swap
                  </Button>
                )}
              </>
            ) : (
              onOpenSwap && (
                <Button size="sm" variant="outline" onClick={onOpenSwap}>
                  <ArrowLeftRight className="mr-1.5 size-3.5" />
                  Swap photographer
                </Button>
              )
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SwapDialog({
  assignment,
  candidates,
  selectedCandidateId,
  onSelectCandidate,
  onClose,
  onConfirm,
  isPending,
}: {
  assignment: AssignmentSummary | null
  candidates: SwapCandidate[]
  selectedCandidateId: string
  onSelectCandidate: (value: string) => void
  onClose: () => void
  onConfirm: () => void
  isPending: boolean
}) {
  return (
    <Dialog
      open={assignment !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Swap photographer</DialogTitle>
          <DialogDescription>
            {assignment
              ? `Offer your assignment for Request #${assignment.requestId} (${assignment.eventName}) to another active club member.`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <Select value={selectedCandidateId} onValueChange={onSelectCandidate}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose a club member" />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((member) => (
                <SelectItem key={member.id} value={member.id}>
                  {member.displayName} ({member.handle})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={!selectedCandidateId || isPending}
          >
            Send swap offer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
