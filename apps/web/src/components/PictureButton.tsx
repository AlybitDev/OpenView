import { useState, type ReactElement } from 'react'
import { readPicture } from '../data/picture'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'

/** The newest file chosen per drawing; an earlier read may finish later. */
const latest = new Map<string, number>()

interface PictureButtonProps {
  drawing: Drawing
  controller: ChartController
}

/** Picks the file an image drawing shows. */
export function PictureButton({ drawing, controller }: PictureButtonProps): ReactElement {
  const [error, setError] = useState<string | null>(null)
  return (
    <label className="drawing-file">
      {error ?? 'Picture'}
      <input
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          // The chart may show another market by the time the file is read.
          const { symbol } = controller
          const choice = (latest.get(drawing.id) ?? 0) + 1
          latest.set(drawing.id, choice)
          const current = () => latest.get(drawing.id) === choice
          readPicture(file).then(
            (src) => {
              if (!current()) return
              setError(null)
              controller.setPicture(symbol, drawing.id, src)
            },
            () => {
              if (current()) setError('Could not use that file')
            },
          )
        }}
      />
    </label>
  )
}
