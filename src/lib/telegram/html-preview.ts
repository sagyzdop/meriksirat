export type TelegramTagName = 'b' | 'i' | 'u' | 's' | 'code' | 'tg-spoiler'

export type TelegramPreviewNode =
  | { type: 'text'; value: string }
  | { type: 'link'; url: string }
  | { type: 'tag'; tag: TelegramTagName; children: TelegramPreviewNode[] }

export interface TelegramHtmlParseResult {
  nodes: TelegramPreviewNode[]
  warning: string | null
}

const TAG_ALIASES: Record<string, TelegramTagName> = {
  b: 'b',
  strong: 'b',
  i: 'i',
  em: 'i',
  u: 'u',
  ins: 'u',
  s: 's',
  strike: 's',
  del: 's',
  code: 'code',
  'tg-spoiler': 'tg-spoiler',
}

const ENTITY_RE = /&(amp|lt|gt|quot|#39);/g
const BARE_AMP_RE = /&(?!amp;|lt;|gt;|quot;|#39;|#\d+;|#x[\da-fA-F]+;)/
const URL_RE = /(https?:\/\/[^\s]+)/g

function decodeEntities(raw: string): string {
  return raw.replace(ENTITY_RE, (_, name: string) => {
    if (name === 'amp') return '&'
    if (name === 'lt') return '<'
    if (name === 'gt') return '>'
    if (name === 'quot') return '"'
    if (name === '#39') return "'"
    return _
  })
}

function splitTextAndLinks(raw: string): TelegramPreviewNode[] {
  const decoded = decodeEntities(raw)
  if (!decoded) return []
  const parts = decoded.split(URL_RE)
  const nodes: TelegramPreviewNode[] = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (!part) continue
    if (i % 2 === 1) {
      nodes.push({ type: 'link', url: part })
    } else {
      nodes.push({ type: 'text', value: part })
    }
  }
  return nodes
}

export function parseTelegramHtml(input: string): TelegramHtmlParseResult {
  const root: TelegramPreviewNode[] = []
  const stack: Array<{
    rawTag: string
    tag: TelegramTagName
    children: TelegramPreviewNode[]
  }> = []
  let warning: string | null = null

  const currentChildren = () =>
    stack.length > 0 ? stack[stack.length - 1].children : root

  const pushText = (segment: string) => {
    if (!segment) return
    if (!warning && BARE_AMP_RE.test(segment)) {
      warning =
        'Unescaped "&" detected — use "&amp;" or Telegram may reject the post.'
    }
    currentChildren().push(...splitTextAndLinks(segment))
  }

  let cursor = 0
  while (cursor < input.length) {
    const lt = input.indexOf('<', cursor)
    if (lt === -1) {
      pushText(input.slice(cursor))
      break
    }

    if (lt > cursor) {
      pushText(input.slice(cursor, lt))
    }

    const gt = input.indexOf('>', lt + 1)
    if (gt === -1) {
      if (!warning) {
        warning = 'Unescaped "<" detected — use "&lt;" or close the HTML tag.'
      }
      pushText(input.slice(lt))
      break
    }

    const inside = input.slice(lt + 1, gt).trim()
    const tagMatch = /^(\/?)([a-zA-Z][a-zA-Z0-9-]*)$/.exec(inside)
    if (!tagMatch) {
      if (!warning) {
        warning = `Invalid HTML tag "<${inside}>" — escape literal "<" as "&lt;".`
      }
      pushText(input.slice(lt, gt + 1))
      cursor = gt + 1
      continue
    }

    const isClosing = tagMatch[1] === '/'
    const rawName = tagMatch[2].toLowerCase()
    const normalized = TAG_ALIASES[rawName]

    if (!normalized) {
      if (!warning) {
        warning = `Unsupported Telegram tag "<${inside}>".`
      }
      pushText(input.slice(lt, gt + 1))
      cursor = gt + 1
      continue
    }

    if (!isClosing) {
      stack.push({ rawTag: rawName, tag: normalized, children: [] })
    } else {
      const top = stack[stack.length - 1]
      if (!top || top.rawTag !== rawName) {
        if (!warning) {
          warning = top
            ? `Mismatched closing tag "</${rawName}>" (expected "</${top.rawTag}>").`
            : `Unexpected closing tag "</${rawName}>".`
        }
      } else {
        stack.pop()
        currentChildren().push({
          type: 'tag',
          tag: top.tag,
          children: top.children,
        })
      }
    }

    cursor = gt + 1
  }

  while (stack.length > 0) {
    const unclosed = stack.pop()!
    if (!warning) {
      warning = `Unclosed "<${unclosed.rawTag}>" tag.`
    }
    currentChildren().push({
      type: 'tag',
      tag: unclosed.tag,
      children: unclosed.children,
    })
  }

  return { nodes: root, warning }
}
