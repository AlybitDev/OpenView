import { memo, type ReactElement, type ReactNode } from 'react'
import { parseMarkdown, type Block, type Inline } from '../lib/markdown'
import './Markdown.css'

const inline = (parts: readonly Inline[]): ReactNode =>
  parts.map((part, i) => {
    if (part.type === 'text') return part.text
    if (part.type === 'break') return <br key={i} />
    if (part.type === 'code') return <code key={i}>{part.text}</code>
    if (part.type === 'link') {
      return (
        // The address shows on hover: the words around a link are the model's.
        <a key={i} href={part.href} title={part.href} target="_blank" rel="noreferrer">
          {inline(part.children)}
        </a>
      )
    }
    const Tag = part.type
    return <Tag key={i}>{inline(part.children)}</Tag>
  })

function block(node: Block, i: number): ReactElement {
  if (node.type === 'paragraph') return <p key={i}>{inline(node.children)}</p>
  if (node.type === 'heading') return node.level <= 2 ? <h3 key={i}>{inline(node.children)}</h3> : <h4 key={i}>{inline(node.children)}</h4>
  if (node.type === 'code') {
    return (
      <pre key={i} tabIndex={0}>
        <code>{node.text}</code>
      </pre>
    )
  }
  if (node.type === 'rule') return <hr key={i} />
  if (node.type === 'quote') return <blockquote key={i}>{node.blocks.map(block)}</blockquote>
  if (node.type === 'list') {
    const items = node.items.map((item, at) => (
      <li key={at}>
        {inline(item.children)}
        {item.blocks.map(block)}
      </li>
    ))
    return node.ordered ? (
      <ol key={i} start={node.start}>
        {items}
      </ol>
    ) : (
      <ul key={i}>{items}</ul>
    )
  }
  return (
    <div key={i} className="markdown-table" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {node.head.map((cell, at) => (
              <th key={at} scope="col">
                {inline(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {node.rows.map((row, at) => (
            <tr key={at}>
              {row.map((cell, column) => (
                <td key={column}>{inline(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A reply's markdown, as elements. */
export const Markdown = memo(function Markdown({ source }: { source: string }): ReactElement {
  return <div className="markdown">{parseMarkdown(source).map(block)}</div>
})
