/**
 * The markdown a model writes, parsed to a tree. Text is never turned into
 * HTML, pictures are not fetched and only web links are followed, so nothing a
 * reply contains can run or call out.
 */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'break' }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] }

export interface ListItem {
  children: Inline[]
  blocks: Block[]
}

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: number; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'rule' }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] }

/** Deeper nesting than this is shown as plain text. */
const MAX_DEPTH = 6

// In order: code, link, bold, strike, italic. Underscores inside words, as in
// `end_time`, are not emphasis.
const INLINE =
  /`([^`\n]+)`|\[([^\]\n]{1,300})\]\(([^()\s]{1,500})\)|\*\*(?=\S)([^\n]*?\S)\*\*|__(?=\S)([^\n]*?\S)__|~~(?=\S)([^\n]*?\S)~~|\*(?=[^\s*])([^*\n]*[^\s*])\*|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]*[^\s_])_(?![\p{L}\p{N}_])/u

export function parseInline(source: string, depth = 0): Inline[] {
  const out: Inline[] = []
  const text = (value: string) => {
    value.split('\n').forEach((line, i) => {
      if (i > 0) out.push({ type: 'break' })
      if (line) out.push({ type: 'text', text: line })
    })
  }
  let rest = source
  while (rest) {
    const match = depth < MAX_DEPTH ? INLINE.exec(rest) : null
    if (!match) break
    text(rest.slice(0, match.index))
    const [whole, code, label, href, bold, under, struck, star, low] = match
    const inner = (value: string) => parseInline(value, depth + 1)
    if (code !== undefined) out.push({ type: 'code', text: code })
    else if (label !== undefined && href !== undefined) {
      if (/^https?:\/\//i.test(href)) out.push({ type: 'link', href, children: inner(label) })
      else text(whole)
    } else if (bold !== undefined || under !== undefined) out.push({ type: 'strong', children: inner(bold ?? under ?? '') })
    else if (struck !== undefined) out.push({ type: 'del', children: inner(struck) })
    else out.push({ type: 'em', children: inner(star ?? low ?? '') })
    rest = rest.slice(match.index + whole.length)
  }
  text(rest)
  return out
}

const FENCE = /^ {0,3}```/
const HEADING = /^ {0,3}(#{1,6})\s+(.*)$/
const RULE = /^ {0,3}([-*_])(\s*\1){2,}\s*$/
const QUOTE = /^ {0,3}>\s?/
const ITEM = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim())

export function parseMarkdown(source: string, depth = 0): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  if (depth >= MAX_DEPTH) return [{ type: 'paragraph', children: [{ type: 'text', text: source }] }]
  const blocks: Block[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ type: 'paragraph', children: parseInline(paragraph.join('\n')) })
    paragraph = []
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    const heading = HEADING.exec(line)
    const item = ITEM.exec(line)
    if (line.trim() === '') {
      flush()
      i += 1
    } else if (FENCE.test(line)) {
      flush()
      const code: string[] = []
      // A fence still open is a reply still arriving.
      for (i += 1; i < lines.length && !FENCE.test(lines[i] ?? ''); i += 1) code.push(lines[i] ?? '')
      i += 1
      blocks.push({ type: 'code', text: code.join('\n') })
    } else if (heading) {
      flush()
      blocks.push({ type: 'heading', level: (heading[1] ?? '#').length, children: parseInline(heading[2] ?? '') })
      i += 1
    } else if (RULE.test(line)) {
      flush()
      blocks.push({ type: 'rule' })
      i += 1
    } else if (QUOTE.test(line)) {
      flush()
      const quoted: string[] = []
      for (; i < lines.length && QUOTE.test(lines[i] ?? ''); i += 1) quoted.push((lines[i] ?? '').replace(QUOTE, ''))
      blocks.push({ type: 'quote', blocks: parseMarkdown(quoted.join('\n'), depth + 1) })
    } else if (line.includes('|') && DIVIDER.test(lines[i + 1] ?? '') && (lines[i + 1] ?? '').includes('-')) {
      flush()
      const head = cells(line).map((cell) => parseInline(cell))
      const rows: Inline[][][] = []
      for (i += 2; i < lines.length && (lines[i] ?? '').includes('|'); i += 1) {
        const row = cells(lines[i] ?? '')
        rows.push(head.map((_, column) => parseInline(row[column] ?? '')))
      }
      blocks.push({ type: 'table', head, rows })
    } else if (item) {
      flush()
      i = list(lines, i, blocks, depth)
    } else {
      paragraph.push(line.trim())
      i += 1
    }
  }
  flush()
  return blocks
}

/** Reads one list from `from`; returns the line after it. */
function list(lines: readonly string[], from: number, blocks: Block[], depth: number): number {
  const first = ITEM.exec(lines[from] ?? '') as RegExpExecArray
  const indent = (first[1] ?? '').length
  const ordered = /\d/.test(first[2] ?? '')
  const items: ListItem[] = []
  let i = from
  while (i < lines.length) {
    const match = ITEM.exec(lines[i] ?? '')
    if (!match || (match[1] ?? '').length !== indent || /\d/.test(match[2] ?? '') !== ordered) break
    const text = [match[3] ?? '']
    const nested: string[] = []
    for (i += 1; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      const deeper = line.length - line.trimStart().length > indent
      if (line.trim() === '') {
        // A blank line ends the item unless what follows is still inside it.
        const next = lines[i + 1] ?? ''
        if (next.length - next.trimStart().length <= indent || !next.trim()) break
      } else if (!deeper) break
      else if (nested.length === 0 && !ITEM.test(line)) text.push(line.trim())
      else nested.push(line.slice(indent + 2))
    }
    items.push({ children: parseInline(text.join('\n')), blocks: parseMarkdown(nested.join('\n'), depth + 1) })
    // Blank lines between items do not split the list.
    let next = i
    while (next < lines.length && (lines[next] ?? '').trim() === '') next += 1
    if (ITEM.exec(lines[next] ?? '')?.[1]?.length === indent) i = next
  }
  blocks.push({ type: 'list', ordered, start: ordered ? Number.parseInt(first[2] ?? '1', 10) : 1, items })
  return i
}
