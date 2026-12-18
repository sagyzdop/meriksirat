export interface PhotographerEligibilitySubject {
  isMember: boolean
  status: string | null
  bannedAt: Date | null
}

export function isEligiblePhotographer(
  subject: PhotographerEligibilitySubject
): boolean {
  return (
    subject.isMember && subject.status === 'Active' && subject.bannedAt === null
  )
}

export function photographerIneligibilityReason(
  subject: PhotographerEligibilitySubject
): string {
  if (subject.bannedAt !== null) {
    return 'Your account is banned and cannot take photography requests.'
  }
  if (!subject.isMember) {
    return 'Only club members can take photography requests.'
  }
  if (subject.status !== 'Active') {
    return 'Only active club members can take photography requests.'
  }
  return 'You are not eligible to take photography requests.'
}

export function normalizeTelegramUsername(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase()
}
