import { describe, expect, it } from 'vitest'
import { newDrawing, TOOLS } from '../registry'
import type { Handle, ToolEnv } from '../types'
import { tableCells } from './media'

const handle = (x: number, y: number): Handle => ({ x, y, index: x, price: y })
const env = {} as ToolEnv

describe('media tools', () => {
  it('splits a table into capped rows and cells', () => {
    expect(tableCells('a | b\nc')).toEqual([['a', 'b'], ['c']])
    expect(tableCells(Array(20).fill('x').join('\n'))).toHaveLength(12)
  })

  it('shows a frame until a picture is chosen', () => {
    const drawing = newDrawing('image', [{ time: 0, price: 0 }, { time: 1, price: 1 }], 'i')
    const shapes = (src?: string) => TOOLS.image.shapes([handle(0, 0), handle(10, 10)], env, { ...drawing, src })
    expect(shapes()[0]?.type).toBe('path')
    expect(shapes('data:image/png;base64,AA==')[0]?.type).toBe('image')
  })

  it('draws every icon', () => {
    for (const text of TOOLS.icon.choices ?? []) {
      const drawing = { ...newDrawing('icon', [{ time: 0, price: 0 }], 'i'), text }
      expect(TOOLS.icon.shapes([handle(0, 0)], env, drawing)).toHaveLength(1)
    }
  })
})
