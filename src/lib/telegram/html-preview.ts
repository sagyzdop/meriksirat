export type TelegramTagName = 'b' | 'i' | 'u' | 's' | 'code' | 'tg-spoiler'

export type TelegramPreviewNode =
  | { type: 'text'; value: string }
  | { type: 'link'; url: string }
  | { type: 'mention'; handle: string }
  | { type: 'anchor'; href: string; children: TelegramPreviewNode[] }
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
const INLINE_TOKEN_RE =
  /(https?:\/\/[^\s]+)|(^|[^a-zA-Z0-9_])(@[a-zA-Z0-9_]{3,32})\b/g
const ANCHOR_OPEN_RE = /^a\s+href=(?:"([^"]+)"|'([^']+)')$/i
const ALLOWED_HREF_RE = /^(https?:\/\/|tg:\/\/)/i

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

function splitTextAndTokens(raw: string): TelegramPreviewNode[] {
  const decoded = decodeEntities(raw)
  if (!decoded) return []
  const nodes: TelegramPreviewNode[] = []
  let lastIndex = 0
  INLINE_TOKEN_RE.lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = INLINE_TOKEN_RE.exec(decoded)) !== null) {
    if (match[1]) {
      if (match.index > lastIndex) {
        nodes.push({
          type: 'text',
          value: decoded.slice(lastIndex, match.index),
        })
      }
      nodes.push({ type: 'link', url: match[1] })
      lastIndex = match.index + match[1].length
    } else if (match[3]) {
      const prefixLen = match[2]?.length ?? 0
      const mentionStart = match.index + prefixLen
      if (mentionStart > lastIndex) {
        nodes.push({
          type: 'text',
          value: decoded.slice(lastIndex, mentionStart),
        })
      }
      nodes.push({ type: 'mention', handle: match[3] })
      lastIndex = mentionStart + match[3].length
    }
  }

  if (lastIndex < decoded.length) {
    nodes.push({ type: 'text', value: decoded.slice(lastIndex) })
  }
  return nodes
}

export function parseTelegramHtml(input: string): TelegramHtmlParseResult {
  const root: TelegramPreviewNode[] = []
  const stack: Array<
    | {
        rawTag: string
        kind: 'tag'
        tag: TelegramTagName
        children: TelegramPreviewNode[]
      }
    | {
        rawTag: 'a'
        kind: 'anchor'
        href: string
        children: TelegramPreviewNode[]
      }
  > = []
  let warning: string | null = null

  const currentChildren = () =>
    stack.length > 0 ? stack[stack.length - 1].children : root

  const pushText = (segment: string) => {
    if (!segment) return
    if (!warning && BARE_AMP_RE.test(segment)) {
      warning =
        'Unescaped "&" detected — use "&amp;" or Telegram may reject the post.'
    }
    currentChildren().push(...splitTextAndTokens(segment))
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
    const anchorMatch = ANCHOR_OPEN_RE.exec(inside)
    if (anchorMatch) {
      const href = decodeEntities(anchorMatch[1] ?? anchorMatch[2] ?? '').trim()
      if (!ALLOWED_HREF_RE.test(href)) {
        if (!warning) {
          warning = `Unsupported link URL "${href}" in <a> tag.`
        }
        pushText(input.slice(lt, gt + 1))
      } else {
        stack.push({ rawTag: 'a', kind: 'anchor', href, children: [] })
      }
      cursor = gt + 1
      continue
    }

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

    if (isClosing && rawName === 'a') {
      const top = stack[stack.length - 1]
      if (!top || top.kind !== 'anchor') {
        if (!warning) {
          warning = top
            ? `Mismatched closing tag "</a>" (expected "</${top.rawTag}>").`
            : 'Unexpected closing tag "</a>".'
        }
      } else {
        stack.pop()
        currentChildren().push({
          type: 'anchor',
          href: top.href,
          children: top.children,
        })
      }
      cursor = gt + 1
      continue
    }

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
      stack.push({
        rawTag: rawName,
        kind: 'tag',
        tag: normalized,
        children: [],
      })
    } else {
      const top = stack[stack.length - 1]
      if (!top || top.kind !== 'tag' || top.rawTag !== rawName) {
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
    if (unclosed.kind === 'anchor') {
      currentChildren().push({
        type: 'anchor',
        href: unclosed.href,
        children: unclosed.children,
      })
    } else {
      currentChildren().push({
        type: 'tag',
        tag: unclosed.tag,
        children: unclosed.children,
      })
    }
  }

  return { nodes: root, warning }
}
