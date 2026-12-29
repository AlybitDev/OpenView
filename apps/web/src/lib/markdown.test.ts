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

  it('closes a fence only with one as long, and nothing after it', () => {
    expect(parseMarkdown('````\n```\n```js\n````\nafter').map((block) => (block.type === 'code' ? block.text : block.type))).toEqual([
      '```\n```js',
      'paragraph',
    ])
  })

  it('keeps escaped pipes in cells, and a rule under prose with a pipe', () => {
    const [table] = parseMarkdown('| Expression | Value |\n|---|---|\n| a\\|b | 1 |')
    expect(table?.type === 'table' && table.rows[0]).toEqual([[{ type: 'text', text: 'a|b' }], [{ type: 'text', text: '1' }]])
    expect(parseMarkdown('Bull | bear\n---').map((block) => block.type)).toEqual(['paragraph', 'rule'])
  })

  it('keeps blocks and text inside their list item, over blank lines', () => {
    const [code] = parseMarkdown('- item\n  ```js\n  x\n\n  y\n  ```')
    expect(code?.type === 'list' && code.items[0]?.blocks).toEqual([{ type: 'code', text: 'x\n\ny' }])
    const blocks = parseMarkdown('1. BTC\n\n\n   support 1\n\n\n   > quoted')
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.type === 'list' && blocks[0].items[0]?.blocks[0]?.type).toBe('quote')
  })

  it('stays quick and shallow on hostile text', () => {
    const start = performance.now()
    parseMarkdown(`${'> '.repeat(5000)}x\n${'*a '.repeat(5000)}\n${'['.repeat(5000)}`)
    parseMarkdown('**a '.repeat(16000))
    parseMarkdown(`a|b\n-${' '.repeat(32000)}x`)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})
