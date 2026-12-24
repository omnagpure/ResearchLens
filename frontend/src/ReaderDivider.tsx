import { useEffect, useState } from 'react'

const initialWidth = 48
const min = 35
const max = 65
const key = 'researchlens-reader-width'
const clamp = (width: number) => Math.min(max, Math.max(min, Math.round(width)))

export function useReaderWidth() {
  const [width, change] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (saved >= min && saved <= max) return clamp(saved)
    } catch { /* Storage is optional. */ }
    return initialWidth
  })
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(key, String(width)) } catch { /* Session only. */ }
    }, 100)
    return () => clearTimeout(timer)
  }, [width])
  return [width, change] as const
}

export function ReaderDivider({ width, change }: { width: number; change: (value: number) => void }) {
  return <div className="reader-divider" tabIndex={0} role="separator" aria-label="Resize PDF reader"
    aria-orientation="vertical" aria-controls="workspace-reader" aria-valuenow={width}
    aria-valuemin={min} aria-valuemax={max} aria-valuetext={width + '% of reading workspace'}
    title="Drag or use arrow keys to resize. Double-click to reset."
    onPointerDown={e => {
      if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={e => {
      const divider = e.currentTarget
      if (!divider.hasPointerCapture(e.pointerId)) return
      const search = divider.previousElementSibling!.getBoundingClientRect()
      const reader = divider.nextElementSibling!.getBoundingClientRect()
      change(clamp(100 * (reader.right - e.clientX - divider.offsetWidth / 2) / (search.width + reader.width)))
    }}
    onDoubleClick={() => change(initialWidth)}
    onKeyDown={e => {
      const next = { ArrowLeft: width + 2, ArrowRight: width - 2, Home: min, End: max, Enter: initialWidth }[e.key]
      if (next !== undefined) { e.preventDefault(); change(clamp(next)) }
    }}/>
}
