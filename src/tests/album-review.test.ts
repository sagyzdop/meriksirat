import { describe, expect, it } from 'vitest'
import { albumTelegramPostHtml } from '@/lib/albums/share'
import { ApproveAlbumSchema, PublishAlbumSchema } from '@/lib/albums/types'
import { CompleteRequestSchema } from '@/lib/requests/types'
import {
  canApproveAlbum,
  canEditAlbumRequestLink,
  canSubmitAlbumForReview,
  defaultCountsTowardSemesterTotal,
  defaultRevisionDeadlineIso,
  isAlbumPubliclyListed,
} from '@/lib/albums/review'

describe('canSubmitAlbumForReview', () => {
  it('allows draft and revision_required albums only', () => {
    expect(canSubmitAlbumForReview('draft')).toBe(true)
    expect(canSubmitAlbumForReview('revision_required')).toBe(true)
    expect(canSubmitAlbumForReview('awaiting_review')).toBe(false)
    expect(canSubmitAlbumForReview('approved')).toBe(false)
  })
})

describe('canApproveAlbum', () => {
  it('blocks non-admin owner and co-authors from self-approving', () => {
    expect(
      canApproveAlbum({
        reviewerId: 'u1',
        reviewerRole: 'user',
        ownerUserId: 'u1',
        coAuthorIds: ['u2'],
      })
    ).toBe(false)

    expect(
      canApproveAlbum({
        reviewerId: 'u2',
        reviewerRole: 'user',
        ownerUserId: 'u1',
        coAuthorIds: ['u2'],
      })
    ).toBe(false)
  })

  it('allows a non-author reviewer', () => {
    expect(
      canApproveAlbum({
        reviewerId: 'u3',
        reviewerRole: 'user',
        ownerUserId: 'u1',
        coAuthorIds: ['u2'],
      })
    ).toBe(true)
  })

  it('allows an admin to approve even their own album', () => {
    expect(
      canApproveAlbum({
        reviewerId: 'u1',
        reviewerRole: 'admin',
        ownerUserId: 'u1',
        coAuthorIds: [],
      })
    ).toBe(true)
  })
})

describe('defaultCountsTowardSemesterTotal', () => {
  it('defaults to true for request-linked albums and false for self-initiative', () => {
    expect(defaultCountsTowardSemesterTotal(42)).toBe(true)
    expect(defaultCountsTowardSemesterTotal(null)).toBe(false)
    expect(defaultCountsTowardSemesterTotal(undefined)).toBe(false)
  })
})

describe('canEditAlbumRequestLink', () => {
  it('allows authors before approval and only staff after approval', () => {
    expect(
      canEditAlbumRequestLink({
        reviewStatus: 'draft',
        canManageOrReview: false,
      })
    ).toBe(true)
    expect(
      canEditAlbumRequestLink({
        reviewStatus: 'revision_required',
        canManageOrReview: false,
      })
    ).toBe(true)
    expect(
      canEditAlbumRequestLink({
        reviewStatus: 'approved',
        canManageOrReview: false,
      })
    ).toBe(false)
    expect(
      canEditAlbumRequestLink({
        reviewStatus: 'approved',
        canManageOrReview: true,
      })
    ).toBe(true)
  })
})

describe('isAlbumPubliclyListed', () => {
  it('requires non-deleted, approved, and listed', () => {
    expect(
      isAlbumPubliclyListed({
        deletedAt: null,
        reviewStatus: 'approved',
        listed: true,
      })
    ).toBe(true)
    expect(
      isAlbumPubliclyListed({
        deletedAt: null,
        reviewStatus: 'approved',
        listed: false,
      })
    ).toBe(false)
    expect(
      isAlbumPubliclyListed({
        deletedAt: null,
        reviewStatus: 'awaiting_review',
        listed: true,
      })
    ).toBe(false)
    expect(
      isAlbumPubliclyListed({
        deletedAt: new Date(),
        reviewStatus: 'approved',
        listed: true,
      })
    ).toBe(false)
  })
})

describe('defaultRevisionDeadlineIso', () => {
  const now = new Date('2026-10-20T09:00:00Z')

  it('keeps an existing future deadline', () => {
    expect(defaultRevisionDeadlineIso('2026-10-25T00:00:00Z', now)).toBe(
      '2026-10-25'
    )
  })

  it('defaults to 3 days ahead in club timezone when deadline is today, past, or missing', () => {
    expect(defaultRevisionDeadlineIso('2026-10-20T00:00:00Z', now)).toBe(
      '2026-10-23'
    )
    expect(defaultRevisionDeadlineIso('2026-10-18T00:00:00Z', now)).toBe(
      '2026-10-23'
    )
    expect(defaultRevisionDeadlineIso(null, now)).toBe('2026-10-23')
  })

  it('uses Asia/Almaty date boundary near UTC midnight', () => {
    const lateUtc = new Date('2026-10-20T20:00:00Z')
    expect(defaultRevisionDeadlineIso(null, lateUtc)).toBe('2026-10-24')
  })
})

describe('QT vs Internal schemas', () => {
  it('ApproveAlbumSchema only requires albumId (quality approval only)', () => {
    expect(ApproveAlbumSchema.parse({ albumId: 'alb1' })).toEqual({
      albumId: 'alb1',
    })
  })

  it('PublishAlbumSchema validates Internal listing, credit, and optional Telegram posting', () => {
    const parsed = PublishAlbumSchema.parse({
      albumId: 'alb1',
      listed: false,
      countsTowardSemesterTotal: true,
      confirmedCoAuthorIds: ['u2'],
    })
    expect(parsed.postToTelegram).toBe(false)
    expect(parsed.listed).toBe(false)
    expect(parsed.countsTowardSemesterTotal).toBe(true)
  })

  it('CompleteRequestSchema defaults off-platform semester credit to false', () => {
    expect(CompleteRequestSchema.parse({ requestId: 104 })).toEqual({
      requestId: 104,
      countsTowardSemesterTotal: false,
    })
    expect(
      CompleteRequestSchema.parse({
        requestId: 104,
        countsTowardSemesterTotal: true,
      })
    ).toEqual({
      requestId: 104,
      countsTowardSemesterTotal: true,
    })
  })
})

describe('albumTelegramPostHtml', () => {
  it('formats title bold, description spoiler, authors italic with linked telegrams, and bare link', () => {
    const html = albumTelegramPostHtml(
      {
        id: 'abc123',
        title: 'NU Spring <Hackathon> & Gala',
        description: 'Photos from C2 & atrium',
        authors: [
          { id: 'u1', name: 'Amina Nur', telegramUsername: '@amina_n' },
          {
            id: 'u2',
            name: 'Dana <S>',
            telegramUsername: null,
            telegramChatId: '987654321',
          },
          { id: 'u3', name: 'Madiyar', telegramUsername: null },
        ],
      },
      'https://nuimg.sagyzdop.com'
    )
    expect(html).toBe(
      [
        '<b>NU Spring &lt;Hackathon&gt; &amp; Gala</b>',
        '<tg-spoiler>Photos from C2 &amp; atrium</tg-spoiler>',
        '<i>by @amina_n, <a href="tg://user?id=987654321">Dana &lt;S&gt;</a>, Madiyar</i>',
        'https://nuimg.sagyzdop.com/albums/abc123',
      ].join('\n\n')
    )
  })

  it('omits the spoiler section when description is empty', () => {
    const html = albumTelegramPostHtml(
      {
        id: 'xyz789',
        title: 'Campus Walk',
        description: '   ',
        authors: [{ id: 'u1', name: 'Timur', telegramUsername: 'timur' }],
      },
      'https://nuimg.sagyzdop.com'
    )
    expect(html).toBe(
      [
        '<b>Campus Walk</b>',
        '<i>by @timur</i>',
        'https://nuimg.sagyzdop.com/albums/xyz789',
      ].join('\n\n')
    )
  })
})
