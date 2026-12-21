'use client'

import { Button } from '@/components/ui/button'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'

type Point = { x: number; y: number }
type View = Point & { scale: number }
type ZoomControls = { transform: CSSProperties; zoomed: boolean; reset: () => void }

const fit: View = { scale: 1, x: 0, y: 0 }
const maxZoom = 4
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)

export function ReceiptZoom({
  children,
  footer,
  onSwipe
}: {
  children: (controls: ZoomControls) => ReactNode
  footer?: (reset: () => void) => ReactNode
  onSwipe?: (direction: -1 | 1) => void
}) {
  const surface = useRef<HTMLDivElement>(null)
  const view = useRef<View>(fit)
  const [value, setValue] = useState<View>(fit)
  const touches = useRef(new Map<number, Point>())
  const start = useRef<Point | null>(null)
  const swiping = useRef(false)

  const update = useCallback((next: View) => {
    const host = surface.current
    const art = host?.querySelector<HTMLElement>('[data-receipt-art]:not([aria-hidden="true"] *)')
    const scale = clamp(next.scale, 1, maxZoom)
    const limitX = art && host ? Math.max(0, (art.offsetWidth * scale - host.clientWidth) / 2) : 0
    const limitY = art && host ? Math.max(0, (art.offsetHeight * scale - host.clientHeight) / 2) : 0
    const bounded = scale === 1 ? fit : {
      scale, x: clamp(next.x, -limitX, limitX), y: clamp(next.y, -limitY, limitY)
    }
    view.current = bounded
    setValue(bounded)
  }, [])

  const zoom = useCallback((scale: number, previous?: Point, current = previous) => {
    const host = surface.current
    if (!host) return
    const old = view.current
    const ratio = clamp(scale, 1, maxZoom) / old.scale
    const rect = host.getBoundingClientRect()
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    const a = previous ?? center
    const b = current ?? center
    update({
      scale,
      x: b.x - center.x - (a.x - center.x - old.x) * ratio,
      y: b.y - center.y - (a.y - center.y - old.y) * ratio
    })
  }, [update])

  const reset = useCallback(() => setValue(fit), [])

  useEffect(() => {
    if (value === fit) view.current = fit
  }, [value])

  useEffect(() => {
    const host = surface.current
    if (!host) return
    function wheel(event: WheelEvent) {
      const old = view.current
      const { deltaX, deltaY } = event
      if (event.ctrlKey) {
        event.preventDefault()
        zoom(old.scale * Math.exp(-deltaY * 0.012), { x: event.clientX, y: event.clientY })
      } else if (old.scale > 1) {
        event.preventDefault()
        update({ ...old, x: old.x - deltaX, y: old.y - deltaY })
      }
    }
    host.addEventListener('wheel', wheel, { passive: false })
    return () => host.removeEventListener('wheel', wheel)
  }, [update, zoom])

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.pointerType === 'mouse' && view.current.scale === 1)) return
    if (touches.current.size >= 2) return
    const p = { x: event.clientX, y: event.clientY }
    if (!touches.current.size) {
      start.current = p
      swiping.current = view.current.scale === 1
    } else {
      swiping.current = false
    }
    touches.current.set(event.pointerId, p)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const old = touches.current.get(event.pointerId)
    if (!old) return
    const other = [...touches.current].find(([id]) => id !== event.pointerId)?.[1]
    const p = { x: event.clientX, y: event.clientY }
    touches.current.set(event.pointerId, p)
    if (other) {
      zoom(view.current.scale * distance(p, other) / Math.max(1, distance(old, other)), midpoint(old, other), midpoint(p, other))
    } else if (view.current.scale > 1) {
      const current = view.current
      update({ ...current, x: current.x + p.x - old.x, y: current.y + p.y - old.y })
    }
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (!touches.current.delete(event.pointerId) || touches.current.size) return
    const origin = start.current
    if (event.type === 'pointerup' && swiping.current && origin && view.current.scale === 1) {
      const dx = event.clientX - origin.x
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(event.clientY - origin.y) * 1.2) {
        onSwipe?.(dx < 0 ? 1 : -1)
      }
    }
    start.current = null
    swiping.current = false
  }

  return (
    <div className='flex size-full min-h-0 min-w-0 flex-col gap-2 text-slate-900'>
      <div role='group' aria-label='Receipt zoom controls' className='flex shrink-0 items-center justify-center gap-2'>
        <Button type='button' variant='outline' size='icon' className='text-foreground' aria-label='Zoom out' disabled={value.scale <= 1} onClick={() => zoom(value.scale / 1.35)}>−</Button>
        <Button type='button' variant='outline' size='sm' className='min-w-20 text-foreground' aria-label='Reset zoom to fit' onClick={() => update(fit)}>
          {value.scale === 1 ? 'Fit' : `${Math.round(value.scale * 100)}%`}
        </Button>
        <Button type='button' variant='outline' size='icon' className='text-foreground' aria-label='Zoom in' disabled={value.scale >= maxZoom} onClick={() => zoom(value.scale * 1.35)}>+</Button>
      </div>
      <div
        ref={surface}
        data-receipt-zoom-surface
        className={`relative flex min-h-0 min-w-0 flex-1 touch-none select-none flex-col overflow-hidden ${value.scale > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}>
        {children({
          zoomed: value.scale > 1,
          reset,
          transform: value.scale === 1 ? {} : {
            transform: `translate(${value.x}px, ${value.y}px) scale(${value.scale})`
          }
        })}
      </div>
      {footer?.(reset)}
    </div>
  )
}
