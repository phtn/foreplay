'use client'

import { Button } from '@/components/ui/button'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'

import { ReceiptZoom } from './receipt-zoom'

const stateText = 'flex size-full items-center justify-center p-3 text-center text-sm text-slate-700'

function PdfPage({ pdf, page, transform }: { pdf: PDFDocumentProxy; page: number; transform?: CSSProperties }) {
  const slot = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const host = slot.current
    if (!host) return

    let active = true
    let render: RenderTask | undefined
    const canvas = document.createElement('canvas')
    canvas.className = 'h-auto w-auto max-h-full max-w-full object-contain'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('data-receipt-art', '')
    canvas.setAttribute('aria-label', `Receipt page ${page}`)

    void (async () => {
      try {
        const source = await pdf.getPage(page)
        if (!active) return

        const natural = source.getViewport({ scale: 1 })
        const viewport = source.getViewport({ scale: 2400 / Math.max(natural.width, natural.height) })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        render = source.render({ canvas, viewport })
        await render.promise
        if (!active) return
        host.replaceChildren(canvas)
        setStatus('ready')
      } catch {
        if (active) setStatus('error')
      }
    })()

    return () => {
      active = false
      render?.cancel()
      canvas.remove()
    }
  }, [pdf, page])

  return (
    <>
      <div ref={slot} className='flex size-full min-w-0 items-center justify-center' style={transform} />
      {status !== 'ready' ? (
        <div className={`absolute inset-0 ${stateText}`} role='status'>
          {status === 'loading' ? 'Rendering page…' : 'This page could not be rendered. Use Open external below.'}
        </div>
      ) : null}
    </>
  )
}

export function ReceiptPdfPreview({ url }: { url: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [error, setError] = useState(false)
  const [page, setPage] = useState(1)
  const rail = useRef<HTMLDivElement>(null)
  const railId = useId()

  useEffect(() => {
    let active = true
    let task: PDFDocumentLoadingTask | undefined

    void (async () => {
      try {
        const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
        if (!active) return
        GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href
        task = getDocument({ url, enableXfa: false, maxImageSize: 32_000_000 })
        const document = await task.promise
        if (active) setPdf(document)
      } catch {
        if (active) setError(true)
      }
    })()

    return () => {
      active = false
      if (task) void task.destroy().catch(() => {})
    }
  }, [url])

  if (error) {
    return <p role='status' className={stateText}>This receipt cannot be previewed inline. Use Open external below.</p>
  }
  if (!pdf) return <p role='status' className={stateText}>Loading PDF receipt…</p>

  const count = pdf.numPages
  function goTo(next: number) {
    const scroller = rail.current
    if (scroller && next >= 1 && next <= count) {
      scroller.scrollTo({ left: (next - 1) * scroller.clientWidth })
    }
  }

  return (
    <ReceiptZoom
      onSwipe={(direction) => goTo(page + direction)}
      footer={(reset) => count > 1 ? (
        <nav aria-label='Receipt pagination' className='flex shrink-0 items-center justify-center gap-3'>
          <Button type='button' size='sm' variant='outline' className='text-foreground' aria-controls={railId} disabled={page <= 1} onClick={() => { reset(); goTo(page - 1) }}>
            Previous
          </Button>
          <span aria-live='polite' aria-atomic='true' className='whitespace-nowrap text-xs font-medium tabular-nums'>
            Page {page} of {count}
          </span>
          <Button type='button' size='sm' variant='outline' className='text-foreground' aria-controls={railId} disabled={page >= count} onClick={() => { reset(); goTo(page + 1) }}>
            Next
          </Button>
        </nav>
      ) : null}>
      {({ transform, zoomed, reset }) => (
        <div
          id={railId}
          ref={rail}
          role='region'
          aria-label='Receipt PDF pages'
          tabIndex={0}
          className={`flex min-h-0 min-w-0 flex-1 snap-x snap-mandatory overscroll-x-contain ${zoomed ? 'overflow-x-hidden' : 'overflow-x-auto'}`}
          onScroll={(event) => {
            const { clientWidth, scrollLeft } = event.currentTarget
            if (clientWidth) setPage(Math.max(1, Math.min(count, Math.round(scrollLeft / clientWidth) + 1)))
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault()
              reset()
              goTo(page + (event.key === 'ArrowRight' ? 1 : -1))
            }
          }}>
          {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
            <div key={n} className='relative flex h-full w-full shrink-0 snap-start snap-always items-center justify-center' aria-hidden={n !== page}>
              {Math.abs(n - page) <= 1 ? <PdfPage pdf={pdf} page={n} transform={n === page ? transform : undefined} /> : null}
            </div>
          ))}
        </div>
      )}
    </ReceiptZoom>
  )
}
