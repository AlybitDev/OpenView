import { describe, expect, it } from 'vitest'
import { paneStudies, studyExtent, type StudyPane } from './studies.ts'

const base: StudyPane = {
  id: 'rsi',
  label: 'RSI 14',
  color: '#a371f7',
  values: [null, 20, 80, null],
}

describe('studyExtent', () => {
  it('uses a fixed domain when the study declares one', () => {
    expect(studyExtent({ ...base, domain: { min: 0, max: 100 } }, 0, 4)).toEqual({
      min: 0,
      max: 100,
    })
  })

  it('pads the visible extremes', () => {
    expect(studyExtent(base, 0, 4)).toEqual({ min: 14, max: 86 })
  })

  it('windows the values to the visible range', () => {
    expect(studyExtent(base, 1, 2)).toEqual({ min: 18, max: 22 })
  })

  it('includes the signal and histogram', () => {
    const study: StudyPane = {
      ...base,
      values: [1, 2],
      signal: [null, 4],
      histogram: [-3, null],
    }
    const extent = studyExtent(study, 0, 2)
    expect(extent.min).toBeCloseTo(-3.7, 10)
    expect(extent.max).toBeCloseTo(4.7, 10)
  })

  it('keeps zero in range for histogram and bar panes', () => {
    const histogram: StudyPane = { ...base, values: [5, 6], histogram: [5, 6] }
    expect(studyExtent(histogram, 0, 2).min).toBe(0)
    const bars: StudyPane = { ...base, values: [5, 6], bars: true }
    expect(studyExtent(bars, 0, 2).min).toBe(0)
  })

  it('falls back to a unit range when nothing is defined', () => {
    expect(studyExtent({ ...base, values: [null, null] }, 0, 2)).toEqual({ min: 0, max: 1 })
  })
})

describe('paneStudies', () => {
  it('leaves volume out, since it is drawn over the price', () => {
    const study = (id: string) => ({ id, label: id, color: '#000', values: [], onPrice: id === 'volume' })
    expect(paneStudies([study('volume'), study('rsi')]).map((pane) => pane.id)).toEqual(['rsi'])
  })
})
