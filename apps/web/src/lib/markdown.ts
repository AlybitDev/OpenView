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
// `end_time`, are not emphasis. A span has a longest length, so a long line of
// openers with no end stays quick to read.
const INLINE =
  /`([^`\n]+)`|\[([^\]\n]{1,300})\]\(([^()\s]{1,500})\)|\*\*(?=\S)([^\n]{0,800}?\S)\*\*|__(?=\S)([^\n]{0,800}?\S)__|~~(?=\S)([^\n]{0,800}?\S)~~|\*(?=[^\s*])([^*\n]*[^\s*])\*|(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]*[^\s_])_(?![\p{L}\p{N}_])/u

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

const FENCE = /^ {0,3}(`{3,})/
const FENCE_END = /^ {0,3}(`{3,})\s*$/
const HEADING = /^ {0,3}(#{1,6})\s+(.*)$/
const RULE = /^ {0,3}([-*_])(\s*\1){2,}\s*$/
const QUOTE = /^ {0,3}>\s?/
const ITEM = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/
// A backslash keeps a pipe inside its cell.
const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, '|'))

/** A table starts where a header is followed by a `---` cell for each of its own. */
function startsTable(line: string, next: string): boolean {
  if (!line.includes('|') || !next.includes('-')) return false
  const divider = cells(next)
  return divider.length === cells(line).length && divider.every((cell) => /^:?-+:?$/.test(cell))
}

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
      const length = FENCE.exec(line)?.[1]?.length ?? 3
      const ends = (candidate: string) => (FENCE_END.exec(candidate)?.[1]?.length ?? 0) >= length
      // A fence still open is a reply still arriving.
      for (i += 1; i < lines.length && !ends(lines[i] ?? ''); i += 1) code.push(lines[i] ?? '')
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
    } else if (startsTable(line, lines[i + 1] ?? '')) {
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

/** Whether a line inside a list item begins something other than more of its words. */
function startsBlock(line: string, next: string): boolean {
  const bare = line.trimStart()
  return [ITEM, FENCE, QUOTE, HEADING].some((pattern) => pattern.test(bare)) || startsTable(bare, next.trimStart())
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
    // How far the item's own words are indented.
    const content = (lines[i] ?? '').length - (match[3] ?? '').length
    for (i += 1; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      const deeper = line.length - line.trimStart().length > indent
      if (line.trim() === '') {
        // Blank lines end the item unless what follows them is still inside it.
        let after = i + 1
        while (after < lines.length && (lines[after] ?? '').trim() === '') after += 1
        const next = lines[after] ?? ''
        if (!next.trim() || next.length - next.trimStart().length <= indent) break
        if (nested.length > 0) nested.push('')
        i = after - 1
      } else if (!deeper) break
      else if (nested.length === 0 && !startsBlock(line, lines[i + 1] ?? '')) text.push(line.trim())
      else nested.push(line.slice(Math.min(content, line.length - line.trimStart().length)))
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
