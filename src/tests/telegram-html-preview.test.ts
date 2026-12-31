import { describe, expect, it } from 'vitest'
import { parseTelegramHtml } from '@/lib/telegram/html-preview'

describe('parseTelegramHtml', () => {
  it('parses bold, spoiler, italic, mentions, anchor links, entities, and bare URLs cleanly', () => {
    const res = parseTelegramHtml(
      [
        '<b>NU Spring &amp; Gala</b>',
        '<tg-spoiler>C2 &lt;Atrium&gt; photos</tg-spoiler>',
        '<i>by @amina_n, <a href="tg://user?id=12345">Dana</a></i>',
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
        children: [
          { type: 'text', value: 'by ' },
          { type: 'mention', handle: '@amina_n' },
          { type: 'text', value: ', ' },
          {
            type: 'anchor',
            href: 'tg://user?id=12345',
            children: [{ type: 'text', value: 'Dana' }],
          },
        ],
      },
      { type: 'text', value: '\n\n' },
      { type: 'link', url: 'https://nuimg.sagyzdop.com/albums/abc123' },
    ])
  })

  it('does not treat email addresses as Telegram mentions', () => {
    const res = parseTelegramHtml('Contact team@nu.edu.kz')
    expect(res.warning).toBeNull()
    expect(res.nodes).toEqual([
      { type: 'text', value: 'Contact team@nu.edu.kz' },
    ])
  })

  it('warns on unclosed tags, mismatched tags, unsupported hrefs, and unescaped & or <', () => {
    expect(parseTelegramHtml('<b>Oops').warning).toContain('Unclosed "<b>"')
    expect(parseTelegramHtml('<b>Oops</i>').warning).toContain(
      'Mismatched closing tag'
    )
    expect(
      parseTelegramHtml('<a href="javascript:alert(1)">x</a>').warning
    ).toContain('Unsupported link URL')
    expect(parseTelegramHtml('Q&A night').warning).toContain('Unescaped "&"')
    expect(parseTelegramHtml('a < b').warning).toContain('Unescaped "<"')
  })
})
