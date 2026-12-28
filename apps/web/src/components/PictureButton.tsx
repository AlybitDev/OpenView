import { useState, type ReactElement } from 'react'
import { readPicture } from '../data/picture'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'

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
          readPicture(file).then(
            (src) => {
              setError(null)
              controller.setPicture(drawing.id, src)
            },
            () => setError('Could not use that file'),
          )
        }}
      />
    </label>
  )
}
