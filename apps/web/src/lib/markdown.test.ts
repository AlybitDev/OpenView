import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown } from './markdown'

describe('markdown from a model', () => {
  it('reads emphasis and code, and leaves underscores in names alone', () => {
    expect(parseInline('**+2%** on `end_time` or end_time_ms *now*').map((part) => part.type)).toEqual([
      'strong',
      'text',
      'code',
      'text',
      'em',
    ])
  })

  it('follows web links only, and fetches no pictures', () => {
    expect(parseInline('[docs](https://example.com)')[0]).toMatchObject({ type: 'link', href: 'https://example.com' })
    expect(parseInline('[x](javascript:alert)')).toEqual([{ type: 'text', text: '[x](javascript:alert)' }])
    expect(parseInline('![p](https://example.com/a.png)').map((part) => part.type)).toEqual(['text', 'link'])
  })

  it('reads headings, lists with nesting, and tables', () => {
    const blocks = parseMarkdown(
      '## Levels\n\n1. BTC\n   - support 1\n2. ETH\n\n3. SOL\n\n| Market | Price |\n|---|--:|\n| BTC | 1 |\n\ndone',
    )
    expect(blocks.map((block) => block.type)).toEqual(['heading', 'list', 'table', 'paragraph'])
    const list = blocks[1]
    expect(list?.type === 'list' && [list.ordered, list.items.length, list.items[0]?.blocks[0]?.type]).toEqual([true, 3, 'list'])
    const table = blocks[2]
    expect(table?.type === 'table' && [table.head.length, table.rows.length]).toEqual([2, 1])
  })

  it('shows a reply that is still arriving', () => {
    expect(parseMarkdown('```\nhalf')).toEqual([{ type: 'code', text: 'half' }])
    expect(parseMarkdown('**half')).toEqual([{ type: 'paragraph', children: [{ type: 'text', text: '**half' }] }])
  })

  it('stays quick and shallow on hostile text', () => {
    const start = performance.now()
    parseMarkdown(`${'> '.repeat(5000)}x\n${'*a '.repeat(5000)}\n${'['.repeat(5000)}`)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})
