import { describe, expect, it } from 'vitest'
import { parseTelegramHtml } from '@/lib/telegram/html-preview'

describe('parseTelegramHtml', () => {
  it('parses bold, spoiler, italic, entities, and bare URLs cleanly', () => {
    const res = parseTelegramHtml(
      [
        '<b>NU Spring &amp; Gala</b>',
        '<tg-spoiler>C2 &lt;Atrium&gt; photos</tg-spoiler>',
        '<i>by @amina_n</i>',
        'https://nuimg.sagyzdop.com/albums/abc123',
      ].join('\n\n')
    )
    expect(res.warning).toBeNull()
    expect(res.nodes).toEqual([
      {
        type: 'tag',
        tag: 'b',
        children: [{ type: 'text', value: 'NU Spring & Gala' }],
      },
      { type: 'text', value: '\n\n' },
      {
        type: 'tag',
        tag: 'tg-spoiler',
        children: [{ type: 'text', value: 'C2 <Atrium> photos' }],
      },
      { type: 'text', value: '\n\n' },
      {
        type: 'tag',
        tag: 'i',
        children: [{ type: 'text', value: 'by @amina_n' }],
      },
      { type: 'text', value: '\n\n' },
      { type: 'link', url: 'https://nuimg.sagyzdop.com/albums/abc123' },
    ])
  })

  it('warns on unclosed tags, mismatched tags, and unescaped & or <', () => {
    expect(parseTelegramHtml('<b>Oops').warning).toContain('Unclosed "<b>"')
    expect(parseTelegramHtml('<b>Oops</i>').warning).toContain(
      'Mismatched closing tag'
    )
    expect(parseTelegramHtml('Q&A night').warning).toContain('Unescaped "&"')
    expect(parseTelegramHtml('a < b').warning).toContain('Unescaped "<"')
  })
})
