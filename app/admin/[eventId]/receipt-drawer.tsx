'use client'

import { Button } from '@/components/ui/button'
import { Icon } from '@/lib/icons'
import { cn } from '@/lib/utils'
import Image from 'next/image'
import { useEffect, useRef, useState, useTransition } from 'react'
import { ReceiptPdfPreview } from './receipt-pdf-preview'
import { ReceiptZoom } from './receipt-zoom'

interface ReceiptDrawerProps {
  amount?: number
  contactEmail?: string
  receiptUrl: string | null
  reference: string
  paymentConfirmed: boolean
  onConfirmPayment: () => Promise<void>
  teamName: string
  uploadedAt?: number
}

const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  maximumFractionDigits: 0
})

export function ReceiptDrawer({
  amount,
  contactEmail,
  receiptUrl,
  reference,
  paymentConfirmed,
  onConfirmPayment,
  teamName,
  uploadedAt
}: ReceiptDrawerProps) {
  const [open, setOpen] = useState(false)
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | null>(null)
  const [confirmationError, setConfirmationError] = useState(false)
  const [isConfirming, startConfirmation] = useTransition()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const showPdf = receiptUrl && (failedPreviewUrl === receiptUrl || /\.pdf(?:[?#]|$)/i.test(receiptUrl))

  useEffect(() => {
    if (!open) {
      return
    }

    const trigger = triggerRef.current
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.documentElement.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      trigger?.focus()
    }
  }, [open])

  function handleConfirmPayment() {
    if (isConfirming || paymentConfirmed) return

    setConfirmationError(false)
    startConfirmation(async () => {
      try {
        await onConfirmPayment()
        setOpen(false)
      } catch {
        setConfirmationError(true)
      }
    })
  }

  if (!receiptUrl) {
    return <span className='font-ios text-xs text-muted-foreground tracking-widest'>N/A</span>
  }

  return (
    <>
      <button
        ref={triggerRef}
        type='button'
        className='font-okx text-xs md:text-xs text-sky-700 gap-1 transition-colors hover:text-sky-600 dark:text-sky-300 dark:hover:text-sky-200 flex items-center'
        onClick={() => {
          setConfirmationError(false)
          setOpen(true)
        }}>
        <span>View</span>
        <Icon name='receipt' className='size-4' />
      </button>

      {open ? (
        <div
          role='dialog'
          aria-modal='true'
          aria-label='Receipt verification'
          className='fixed inset-0 z-100 flex justify-end bg-slate-950/55 backdrop-blur-sm'>
          <button
            type='button'
            aria-label='Close receipt viewer'
            className='absolute inset-0 cursor-default'
            onClick={() => setOpen(false)}
          />

          <aside
            className={cn(
              'relative z-10 flex h-dvh w-full max-w-xl flex-col overflow-hidden bg-background shadow-2xl',
              'animate-in slide-in-from-right duration-200'
            )}>
            <div className='flex items-start justify-between gap-4 p-4 sm:p-5'>
              <div className='min-w-0 space-y-1'>
                <p className='font-ios text-xs uppercase tracking-widest dark:text-sky-500 text-sky-700'>
                  Receipt viewer
                </p>
                <h2 className='truncate font-poly text-xl font-semibold'>{teamName}</h2>
                <p className='truncate font-ios text-xs text-muted-foreground tracking-widest'>{reference}</p>
              </div>
              <Button
                ref={closeButtonRef}
                type='button'
                variant='ghost'
                size='icon-sm'
                className='shrink-0 rounded-full'
                aria-label='Close receipt viewer'
                onClick={() => setOpen(false)}>
                <Icon name='close' className='size-4' />
              </Button>
            </div>

            <div className='grid grid-cols-[1fr_0.6fr_1fr] gap-2 px-2 sm:p-5'>
              {[
                { label: 'Email', value: contactEmail ?? 'N/A' },
                { label: 'Amount', value: amount == null ? 'N/A' : pesoFormatter.format(amount) },
                { label: 'Uploaded', value: uploadedAt == null ? 'N/A' : new Date(uploadedAt).toLocaleString() }
              ].map((item) => (
                <div key={item.label} className='min-w-0 _border border-border/60 bg-muted/20 px-2 py-2'>
                  <p className='font-ios text-[10px] uppercase tracking-widest text-muted-foreground'>{item.label}</p>
                  <p className='mt-1 truncate text-xs font-medium text-foreground/85'>{item.value}</p>
                </div>
              ))}
            </div>

            <div className='min-h-0 flex-1 overflow-hidden bg-slate-950/5 p-0 sm:p-5'>
              <div className='flex h-full min-h-0 items-center justify-center border-border/70 bg-white p-4 sm:p-6 md:rounded-xl md:border'>
                {showPdf ? (
                  <ReceiptPdfPreview key={receiptUrl} url={receiptUrl} />
                ) : (
                  <ReceiptZoom key={receiptUrl}>
                    {({ transform }) => (
                      <div className='flex size-full min-h-0 min-w-0 items-center justify-center' style={transform}>
                        <Image
                          data-receipt-art
                          src={receiptUrl}
                          alt='Payment receipt'
                          width={1600}
                          height={1600}
                          unoptimized
                          draggable={false}
                          className='h-auto w-auto max-h-full max-w-full bg-white object-contain'
                          onError={() => setFailedPreviewUrl(receiptUrl)}
                        />
                      </div>
                    )}
                  </ReceiptZoom>
                )}
              </div>
            </div>

            <div className='grid gap-2 border-t border-border/70 p-4 sm:grid-cols-2 sm:p-2'>
              <a
                href={receiptUrl}
                target='_blank'
                rel='noreferrer'
                className='inline-flex h-12 items-center justify-center rounded-lg border border-border/70 px-3 text-sm transition-colors hover:bg-muted space-x-2'>
                <span>Open external</span>
                <Icon name='external-fill' />
              </a>
              <Button
                type='button'
                className='h-12 bg-foreground text-background hover:bg-foreground/80'
                disabled={isConfirming || paymentConfirmed}
                aria-busy={isConfirming}
                onClick={handleConfirmPayment}>
                {isConfirming ? 'Confirming…' : paymentConfirmed ? 'Payment confirmed' : 'Confirm payment'}
              </Button>
              {confirmationError ? (
                <p role='alert' className='text-sm text-destructive sm:col-span-2'>
                  Unable to confirm payment. Try again.
                </p>
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}
    </>
  )
}
