import * as React from 'react'
import { TriangleAlert } from 'lucide-react'
import {
  parseTelegramHtml,
  type TelegramPreviewNode,
} from '@/lib/telegram/html-preview'
import { cn } from '@/lib/utils'

function SpoilerSpan({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = React.useState(false)
  return (
    <button
      type="button"
      onClick={() => setRevealed((r) => !r)}
      title={revealed ? 'Click to hide spoiler' : 'Click to reveal spoiler'}
      className={cn(
        'inline rounded px-1 py-0.5 text-left transition-colors',
        revealed
          ? 'bg-muted/80 text-foreground'
          : 'bg-muted-foreground/35 select-none hover:bg-muted-foreground/45'
      )}
    >
      <span className={cn(!revealed && 'invisible')}>{children}</span>
    </button>
  )
}

function renderNodes(
  nodes: TelegramPreviewNode[],
  prefix: string
): React.ReactNode {
  return nodes.map((node, index) => {
    const key = `${prefix}-${index}`
    if (node.type === 'text') {
      return <React.Fragment key={key}>{node.value}</React.Fragment>
    }
    if (node.type === 'link') {
      return (
        <span
          key={key}
          className="text-info underline decoration-info/60 underline-offset-2 break-all"
        >
          {node.url}
        </span>
      )
    }
    if (node.type === 'mention') {
      return (
        <span key={key} className="text-info">
          {node.handle}
        </span>
      )
    }
    if (node.type === 'anchor') {
      return (
        <span
          key={key}
          title={node.href}
          className="text-info underline decoration-info/60 underline-offset-2"
        >
          {renderNodes(node.children, key)}
        </span>
      )
    }
    const inner = renderNodes(node.children, key)
    switch (node.tag) {
      case 'b':
        return (
          <strong key={key} className="font-semibold">
            {inner}
          </strong>
        )
      case 'i':
        return (
          <em key={key} className="italic">
            {inner}
          </em>
        )
      case 'u':
        return (
          <span key={key} className="underline underline-offset-2">
            {inner}
          </span>
        )
      case 's':
        return (
          <s key={key} className="line-through">
            {inner}
          </s>
        )
      case 'code':
        return (
          <code
            key={key}
            className="rounded bg-muted px-1 py-0.5 font-mono text-xs"
          >
            {inner}
          </code>
        )
      case 'tg-spoiler':
        return <SpoilerSpan key={key}>{inner}</SpoilerSpan>
    }
  })
}

export function TelegramPostPreview({ text }: { text: string }) {
  const { nodes, warning } = React.useMemo(
    () => parseTelegramHtml(text),
    [text]
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          Telegram preview
        </span>
        <span className="text-[11px] text-muted-foreground">
          Click spoiler to reveal
        </span>
      </div>
      <div className="rounded-lg border bg-muted/40 px-3.5 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
        {text.trim() ? (
          renderNodes(nodes, 'tg')
        ) : (
          <span className="text-muted-foreground">Empty post</span>
        )}
      </div>
      {warning && (
        <p className="flex items-center gap-1.5 text-xs text-warning">
          <TriangleAlert className="size-3.5 shrink-0" />
          <span>{warning}</span>
        </p>
      )}
    </div>
  )
}
