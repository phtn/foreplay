'use client'

import { SectionTitle } from '@/components/layouts/title'
import { QRCodeSVG } from '@/components/qrcode/viewer'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { Id } from '@/convex/_generated/dataModel'
import { useImageConverter } from '@/hooks/use-image-converter'
import { useMobile } from '@/hooks/use-mobile'
import { auth } from '@/lib/firebase/config'
import { Icon, IconName } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { signInWithCustomToken } from 'firebase/auth'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react'
import { generatePaymentMethodQrUploadUrl, saveManualPaymentMethod } from '../actions'
import { PaymentQRCode } from './payment-qrcode'
import type { ManualPaymentMethod, PaymentTournament } from './payments'

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => {
  detect: (image: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>
}

type PaymentsFormProps = {
  adminUid: string
  paymentMethods: ManualPaymentMethod[]
  tournaments: PaymentTournament[]
}

type PaymentFormValues = {
  bankOrEwallet: string
  accountName: string
  accountNumber: string
  tournamentId: Id<'tournaments'> | null
  qrCodeContent: string
  isActive: boolean
}

const emptyFormValues: PaymentFormValues = {
  bankOrEwallet: '',
  accountName: '',
  accountNumber: '',
  tournamentId: null,
  qrCodeContent: '',
  isActive: false
}

const defaultTournamentLabel = 'Default for other tournaments'

async function getPaymentAdminToken(adminUid: string) {
  const sessionError = 'Unable to connect your admin session. Refresh the page and try again.'
  if (!auth) throw new Error(sessionError)

  await auth.authStateReady()
  if (auth.currentUser?.uid === adminUid) {
    return await auth.currentUser.getIdToken(true)
  }

  const response = await fetch('/api/auth/admin-client-token', { method: 'POST' })
  if (!response.ok) throw new Error(sessionError)

  const { token } = (await response.json()) as { token: string }
  const { user } = await signInWithCustomToken(auth, token)
  if (user.uid !== adminUid) throw new Error(sessionError)

  return await user.getIdToken()
}

async function decodeQrCodeFile(file: Blob) {
  const BarcodeDetector = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector

  if (!BarcodeDetector) {
    return null
  }

  const image = await createImageBitmap(file)
  const detector = new BarcodeDetector({ formats: ['qr_code'] })

  try {
    const [barcode] = await detector.detect(image)
    return barcode?.rawValue?.trim() || null
  } finally {
    image.close()
  }
}

function getPaymentFormValues(paymentMethod: ManualPaymentMethod): PaymentFormValues {
  return {
    bankOrEwallet: paymentMethod.bankOrEwallet,
    accountName: paymentMethod.accountName,
    accountNumber: paymentMethod.accountNumber,
    tournamentId: paymentMethod.tournamentId ?? null,
    qrCodeContent: paymentMethod.qrCodeContent ?? '',
    isActive: paymentMethod.isActive === true
  }
}

function formatCardNumber(value: string) {
  const compactValue = value.replace(/\s+/g, '')

  if (!compactValue) {
    return '0000 0000 0000 0000'
  }

  return compactValue.replace(/(.{4})/g, '$1 ').trim()
}

function formatUpdatedAt(value: number | undefined) {
  return value ? new Date(value).toLocaleString() : 'Not saved'
}

export function PaymentsForm({ adminUid, paymentMethods, tournaments }: PaymentsFormProps) {
  const router = useRouter()
  const isMobile = useMobile()
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState<Id<'paymentMethods'> | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [formValues, setFormValues] = useState(emptyFormValues)
  const [qrCodeFile, setQrCodeFile] = useState<File | null>(null)
  const [qrCodePreviewUrl, setQrCodePreviewUrl] = useState<string | null>(null)
  const [qrCodeMessage, setQrCodeMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [previewPaymentMethodId, setPreviewPaymentMethodId] = useState<Id<'paymentMethods'> | null>(null)
  const drawerCloseRef = useRef<HTMLButtonElement>(null)
  const qrImageInputRef = useRef<HTMLInputElement>(null)
  const objectUrlRef = useRef<string | null>(null)
  const { convert, terminate } = useImageConverter()

  const previewQrContent = qrCodeFile ? '' : formValues.qrCodeContent
  const hasQrPreview = Boolean(previewQrContent || qrCodePreviewUrl)
  const selectedPaymentMethod = isCreating
    ? null
    : paymentMethods.find((paymentMethod) => paymentMethod._id === selectedPaymentMethodId)

  const tournamentTitles = new Map(tournaments.map(({ id, title }) => [id, title]))
  const getTournamentLabel = (tournamentId: Id<'tournaments'> | undefined) =>
    tournamentId ? (tournamentTitles.get(tournamentId) ?? 'Tournament unavailable') : defaultTournamentLabel
  const currentActiveDestination = paymentMethods.find(
    (method) =>
      method.isActive &&
      method._id !== selectedPaymentMethod?._id &&
      (method.tournamentId ?? null) === formValues.tournamentId
  )
  const activeDestinationHelp = currentActiveDestination
    ? `Saving as active will deactivate ${currentActiveDestination.bankOrEwallet} (${currentActiveDestination.accountName}).`
    : 'Each tournament can have one active destination.'

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
      }

      terminate()
    }
  }, [terminate])

  useEffect(() => {
    if (
      !isDrawerOpen ||
      !isEditing ||
      qrCodeFile ||
      !selectedPaymentMethod?.qrCodeImageUrl ||
      selectedPaymentMethod.qrCodeContent ||
      formValues.qrCodeContent
    ) {
      return
    }

    const abortController = new AbortController()

    const decodeExistingQrCode = async () => {
      try {
        const response = await fetch(selectedPaymentMethod.qrCodeImageUrl as string, {
          signal: abortController.signal
        })

        if (!response.ok) {
          return
        }

        const decodedContent = await decodeQrCodeFile(await response.blob())

        if (!abortController.signal.aborted && decodedContent) {
          setFormValues((current) => ({ ...current, qrCodeContent: decodedContent }))
          setQrCodeMessage('QR code content detected from the saved image. Save to store it with this destination.')
        }
      } catch {
        // Decoding existing stored QR images is best-effort only.
      }
    }

    void decodeExistingQrCode()

    return () => {
      abortController.abort()
    }
  }, [
    formValues.qrCodeContent,
    isDrawerOpen,
    isEditing,
    qrCodeFile,
    selectedPaymentMethod?.qrCodeContent,
    selectedPaymentMethod?.qrCodeImageUrl
  ])

  const revokePreviewUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }

  const loadPaymentMethod = (paymentMethod: ManualPaymentMethod, edit = false) => {
    revokePreviewUrl()
    setSelectedPaymentMethodId(paymentMethod._id)
    setIsCreating(false)
    setIsEditing(edit)
    setFormValues(getPaymentFormValues(paymentMethod))
    setQrCodeFile(null)
    setQrCodePreviewUrl(paymentMethod.qrCodeImageUrl)
    setQrCodeMessage(null)
    setErrorMessage(null)
    setSuccessMessage(null)
  }

  const startCreate = () => {
    revokePreviewUrl()
    setSelectedPaymentMethodId(null)
    setIsCreating(true)
    setIsEditing(true)
    setFormValues(emptyFormValues)
    setQrCodeFile(null)
    setQrCodePreviewUrl(null)
    setQrCodeMessage(null)
    setErrorMessage(null)
    setSuccessMessage(null)
  }

  const updateFormValue = <Key extends keyof PaymentFormValues>(key: Key, value: PaymentFormValues[Key]) => {
    setFormValues((current) => ({ ...current, [key]: value }))
  }

  const handleQrCodeChange = async (file: File) => {
    revokePreviewUrl()

    setQrCodeFile(file)
    setQrCodeMessage(null)
    setErrorMessage(null)
    setSuccessMessage(null)

    const nextPreviewUrl = URL.createObjectURL(file)
    objectUrlRef.current = nextPreviewUrl
    setQrCodePreviewUrl(nextPreviewUrl)

    try {
      const decodedContent = await decodeQrCodeFile(file)

      if (objectUrlRef.current !== nextPreviewUrl) return

      if (decodedContent) {
        updateFormValue('qrCodeContent', decodedContent)
        setQrCodeMessage('QR code content detected from the uploaded image.')
      } else {
        setQrCodeMessage('QR code content was not detected. Paste it below to generate the payment QR.')
      }
    } catch {
      if (objectUrlRef.current !== nextPreviewUrl) return
      setQrCodeMessage('QR code content was not detected. Paste it below to generate the payment QR.')
    }
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)
    setIsSubmitting(true)

    try {
      const firebaseIdToken = await getPaymentAdminToken(adminUid)
      let qrCodeStorageId: Id<'_storage'> | undefined

      if (qrCodeFile) {
        const convertedQrCode = await convert(qrCodeFile, { format: 'webp', quality: 0.92 })
        const uploadUrl = await generatePaymentMethodQrUploadUrl(firebaseIdToken)
        const uploadResponse = await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            'Content-Type': convertedQrCode.format || 'image/webp'
          },
          body: convertedQrCode.blob
        })

        if (!uploadResponse.ok) {
          throw new Error('Unable to upload this QR code image.')
        }

        const uploadResult = (await uploadResponse.json()) as { storageId: Id<'_storage'> }
        qrCodeStorageId = uploadResult.storageId
      }

      const result = await saveManualPaymentMethod(
        {
          id: selectedPaymentMethod?._id,
          bankOrEwallet: formValues.bankOrEwallet,
          accountName: formValues.accountName,
          accountNumber: formValues.accountNumber,
          tournamentId: formValues.tournamentId ?? undefined,
          qrCodeStorageId,
          qrCodeContent: formValues.qrCodeContent,
          isActive: formValues.isActive
        },
        firebaseIdToken
      )

      if (result.error !== undefined) {
        setErrorMessage(result.error)
        return
      }

      setSelectedPaymentMethodId(result.paymentMethodId)
      setIsCreating(false)
      setIsEditing(false)
      setQrCodeFile(null)
      revokePreviewUrl()
      setQrCodePreviewUrl(null)
      setSuccessMessage('Payment destination saved.')
      drawerCloseRef.current?.focus()
      router.refresh()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save payment destination.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Drawer
      open={isDrawerOpen}
      onOpenChange={(open, eventDetails) => {
        if (isSubmitting) {
          eventDetails.cancel()
          return
        }
        setIsDrawerOpen(open)
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          revokePreviewUrl()
          setQrCodeFile(null)
          setQrCodePreviewUrl(null)
        }
      }}
      swipeDirection={isMobile ? 'down' : 'right'}
      showSwipeHandle={isMobile}>
      <div className='space-y-5 px-2'>
        <div className='flex flex-wrap items-start justify-between gap-3 px-2'>
          <SectionTitle title='Destination' eyebrow='Payments' />
          <DrawerTrigger render={<Button type='button' className='h-10' />} onClick={startCreate}>
            <Icon name='add' aria-hidden='true' className='size-4' />
            <span>Add destination</span>
          </DrawerTrigger>
        </div>

        <section className='grid w-full gap-4 md:grid-cols-2'>
          {paymentMethods.length ? (
            paymentMethods.map((paymentMethod) => (
              <PaymentDestinationCard
                key={paymentMethod._id}
                paymentMethod={paymentMethod}
                tournamentLabel={getTournamentLabel(paymentMethod.tournamentId)}
                selected={isDrawerOpen && paymentMethod._id === selectedPaymentMethod?._id}
                onView={() => loadPaymentMethod(paymentMethod)}
                onEdit={() => loadPaymentMethod(paymentMethod, true)}
                previewOpen={previewPaymentMethodId === paymentMethod._id}
                onTogglePreview={() => {
                  setPreviewPaymentMethodId((current) => (current === paymentMethod._id ? null : paymentMethod._id))
                }}
              />
            ))
          ) : (
            <div className='flex min-h-72 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border/70 bg-muted/10 p-8 text-center md:col-span-2'>
              <Icon name='file' aria-hidden='true' className='size-9 text-muted-foreground/70' />
              <div>
                <p className='font-okx text-base'>No payment destinations</p>
                <p className='mt-1 text-sm text-muted-foreground'>Add a destination to accept manual payments.</p>
              </div>
            </div>
          )}
        </section>
      </div>

      <DrawerContent
        initialFocus={drawerCloseRef}
        className='rounded-2xl transition-[transform,opacity] motion-reduce:transition-none data-[swipe-axis=x]:[--drawer-content-width:calc(100vw/3)] data-[swipe-axis=x]:sm:[--drawer-content-width:calc(100vw/3)] data-[swipe-axis=y]:rounded-b-none data-[swipe-axis=y]:[--drawer-content-width:100%] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-max(1rem,env(safe-area-inset-top)))] data-[swipe-axis=y]:[--drawer-inset:0px]'>
        <DrawerHeader className='gap-3 border-b border-border/60 px-4 pb-4 text-start sm:px-6'>
          <div className='grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1'>
            <DrawerTitle className='wrap-break-word font-okx text-lg font-semibold'>
              {isCreating ? 'Add Payment Destination' : isEditing ? 'Edit Payment Destination' : 'Payment Details'}
            </DrawerTitle>
            <div className='flex shrink-0 items-center gap-2'>
              {!isEditing && selectedPaymentMethod ? (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => {
                    loadPaymentMethod(selectedPaymentMethod, true)
                    drawerCloseRef.current?.focus()
                  }}>
                  Edit
                </Button>
              ) : null}
              <DrawerClose
                ref={drawerCloseRef}
                render={<Button type='button' variant='ghost' size='icon' />}
                aria-label='Close payment drawer'
                disabled={isSubmitting}>
                <Icon name='close' aria-hidden='true' className='size-4' />
              </DrawerClose>
            </div>
            {selectedPaymentMethod ? (
              <DrawerDescription render={<div />} className='col-span-full'>
                <PaymentBankName name={selectedPaymentMethod.bankOrEwallet} />
              </DrawerDescription>
            ) : null}
          </div>
          {isEditing ? (
            <div className='grid min-w-0 justify-items-start gap-2 text-start py-1'>
              <div className='flex items-center gap-2'>
                <Switch
                  id='payment-active'
                  checked={formValues.isActive}
                  aria-labelledby='payment-active-label'
                  aria-describedby='payment-active-help'
                  disabled={isSubmitting}
                  onCheckedChange={(value) => updateFormValue('isActive', value)}
                />
                <Label id='payment-active-label' htmlFor='payment-active'>
                  Activate
                </Label>
              </div>
              <p
                id='payment-active-help'
                className='w-full truncate text-xs text-muted-foreground'
                title={activeDestinationHelp}>
                {activeDestinationHelp}
              </p>
            </div>
          ) : null}
        </DrawerHeader>

        {isEditing ? (
          <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col'>
            <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6'>
              <div className='grid min-w-0 grid-cols-1 gap-4'>
                <div className='grid min-w-0 gap-6'>
                  <div className='grid min-w-0 gap-2'>
                    <Label htmlFor='payment-tournament'>Tournament</Label>
                    <select
                      id='payment-tournament'
                      value={formValues.tournamentId ?? ''}
                      onChange={(event) => {
                        const tournamentId = event.currentTarget.value as Id<'tournaments'> | ''
                        updateFormValue('tournamentId', tournamentId || null)
                      }}
                      aria-describedby='payment-tournament-help'
                      disabled={isSubmitting}
                      className='h-11 w-full min-w-0 rounded-lg border border-input bg-input/30 px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm'>
                      <option value=''>{defaultTournamentLabel}</option>
                      {formValues.tournamentId && !tournamentTitles.has(formValues.tournamentId) ? (
                        <option value={formValues.tournamentId} disabled>
                          Tournament unavailable
                        </option>
                      ) : null}
                      {tournaments.map(({ id, slug, title }) => (
                        <option key={id} value={id}>
                          {title} ({slug})
                        </option>
                      ))}
                    </select>
                    <p id='payment-tournament-help' className='text-xs text-muted-foreground'>
                      The default is used when a tournament has no active destination.
                    </p>
                  </div>

                  <div className='grid gap-2'>
                    <Label htmlFor='payment-bank-ewallet'>Bank name or EWallet</Label>
                    <Input
                      id='payment-bank-ewallet'
                      value={formValues.bankOrEwallet}
                      onChange={(event) => updateFormValue('bankOrEwallet', event.currentTarget.value)}
                      placeholder='GCash, Maya, BDO, BPI'
                      className='h-11'
                      required
                    />
                  </div>

                  <div className='grid gap-2'>
                    <Label htmlFor='payment-account-name'>Account name</Label>
                    <Input
                      id='payment-account-name'
                      value={formValues.accountName}
                      onChange={(event) => updateFormValue('accountName', event.currentTarget.value)}
                      placeholder='Account holder name'
                      className='h-11'
                      required
                    />
                  </div>

                  <div className='grid gap-2'>
                    <Label htmlFor='payment-account-number'>Account number</Label>
                    <Input
                      id='payment-account-number'
                      value={formValues.accountNumber}
                      onChange={(event) => updateFormValue('accountNumber', event.currentTarget.value)}
                      placeholder='Mobile number or bank account number'
                      className='h-11'
                      required
                    />
                  </div>
                </div>

                <div className='grid min-w-0 gap-4'>
                  <div className='grid gap-2'>
                    <input
                      id='payment-qr-code'
                      ref={qrImageInputRef}
                      type='file'
                      accept='image/png,image/jpeg,image/webp,image/avif,image/gif'
                      hidden
                      disabled={isSubmitting}
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0]
                        event.currentTarget.value = ''
                        if (file) void handleQrCodeChange(file)
                      }}
                    />
                    <div
                      className={cn(
                        'relative rounded-lg border border-border/60 bg-background',
                        !hasQrPreview && 'border-dashed'
                      )}>
                      {hasQrPreview ? (
                        <QrPreview
                          qrCodeContent={previewQrContent}
                          qrCodePreviewUrl={qrCodePreviewUrl}
                          className='rounded-none border-0'
                        />
                      ) : null}
                      <button
                        type='button'
                        disabled={isSubmitting}
                        onClick={() => qrImageInputRef.current?.click()}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50',
                          hasQrPreview
                            ? 'min-h-11 rounded-t-none border-t border-border/60 after:absolute after:inset-0'
                            : 'min-h-56 flex-col gap-3 text-muted-foreground'
                        )}>
                        {!hasQrPreview ? <Icon name='file' aria-hidden='true' className='size-8' /> : null}
                        {hasQrPreview ? 'Replace QR code image' : 'Upload QR code image'}
                      </button>
                    </div>
                    {qrCodeMessage ? (
                      <p role='status' className='text-xs text-muted-foreground'>
                        {qrCodeMessage}
                      </p>
                    ) : null}
                  </div>

                  <div className='grid gap-2'>
                    <Label htmlFor='payment-qr-content'>QR code content</Label>
                    <textarea
                      id='payment-qr-content'
                      value={formValues.qrCodeContent}
                      onChange={(event) => updateFormValue('qrCodeContent', event.currentTarget.value)}
                      placeholder='Paste the decoded QR payload if it was not detected automatically'
                      className='min-h-24 w-full resize-y rounded-lg border border-input bg-input/30 px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'
                    />
                  </div>
                </div>
              </div>
            </div>

            <DrawerFooter className='gap-3 border-t border-border/60 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6'>
              {errorMessage ? (
                <p role='alert' className='rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive'>
                  {errorMessage}
                </p>
              ) : null}
              <div className='grid grid-cols-2 gap-3'>
                <Button
                  type='button'
                  variant='outline'
                  className='h-11 justify-center font-poly font-semibold'
                  disabled={isSubmitting}
                  onClick={() => {
                    if (selectedPaymentMethod) {
                      loadPaymentMethod(selectedPaymentMethod)
                      drawerCloseRef.current?.focus()
                    } else {
                      setIsDrawerOpen(false)
                    }
                  }}>
                  Cancel
                </Button>
                <Button
                  type='submit'
                  className='h-11 justify-center font-poly font-semibold text-white pe-5'
                  disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Icon name='spinner-ring' className='size-4' />
                      <span>Saving</span>
                    </>
                  ) : (
                    <>
                      <Icon name='check' className='size-4 opacity-0' />
                      <span>Save</span>
                    </>
                  )}
                </Button>
              </div>
            </DrawerFooter>
          </form>
        ) : (
          <div className='@container min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6'>
            {successMessage ? (
              <p role='status' className='rounded-md bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700'>
                {successMessage}
              </p>
            ) : null}
            {selectedPaymentMethod ? (
              <PaymentDestinationSummary
                paymentMethod={selectedPaymentMethod}
                tournamentLabel={getTournamentLabel(selectedPaymentMethod.tournamentId)}
              />
            ) : null}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  )
}

const paymentBankLogos: Partial<Record<string, IconName>> = {
  bdo: 'bdo',
  'coins.ph': 'coinsph',
  coinsph: 'coinsph',
  gcash: 'gcash',
  gotyme: 'gotyme',
  maya: 'maya',
  securitybank: 'securitybank'
}

function getPaymentBankLogo(bankOrEwallet: string) {
  return paymentBankLogos[bankOrEwallet.toLowerCase().replace(/\s+/g, '')]
}

function PaymentBankName({ name }: { name: string }) {
  const logo = getPaymentBankLogo(name)

  return (
    <div className='flex min-w-0 items-center gap-2'>
      {logo ? <Icon name={logo} aria-hidden='true' className='h-6 w-8 shrink-0' /> : null}
      <span className='min-w-0 wrap-break-word'>{name}</span>
    </div>
  )
}

function PaymentDestinationCard({
  onEdit,
  onTogglePreview,
  onView,
  paymentMethod,
  previewOpen,
  selected,
  tournamentLabel
}: {
  onEdit: () => void
  onTogglePreview: () => void
  onView: () => void
  paymentMethod: ManualPaymentMethod
  previewOpen: boolean
  selected: boolean
  tournamentLabel: string
}) {
  const previewId = `payment-qr-preview-${paymentMethod._id}`
  const hasQrCode = Boolean(paymentMethod.qrCodeContent?.trim() || paymentMethod.qrCodeImageUrl)
  const bankLogo = getPaymentBankLogo(paymentMethod.bankOrEwallet)

  return (
    <article
      className={cn(
        'overflow-hidden rounded-2xl border bg-card shadow-sm transition-colors',
        selected ? 'border-sky-200/70 ring-2 ring-sky-200/5' : 'border-border/70',
        { grayscale: !paymentMethod.isActive }
      )}>
      <div className='relative aspect-[1.64] overflow-hidden bg-[linear-gradient(135deg,#0f172a,#1f2937_48%,#0e7490)] p-5 text-white'>
        <div className='absolute inset-x-0 top-0 h-16 bg-white/8' />
        <div className='absolute -right-10 bottom-8 h-28 w-48 rotate-[-22deg] bg-white/10' />
        <div className='relative flex h-full flex-col justify-between space-y-2'>
          <div className='flex items-start justify-between'>
            {bankLogo ? <Icon name={bankLogo} className='size-16' /> : <div className='size-16' />}
            <span
              className={cn(
                'rounded-full px-2.5 py-1 font-ios text-[10px] uppercase tracking-widest border',
                paymentMethod.isActive
                  ? 'bg-zinc-900 text-emerald-400 border-emerald-400/60'
                  : 'bg-white/12 text-white/70'
              )}>
              {paymentMethod.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>

          <div className='grid gap-4'>
            <div className='h-8 w-11 rounded-md border border-white/25 bg-[linear-gradient(135deg,#f7e7a1,#b88920)] shadow-inner' />
            <p className='font-mono text-base tracking-[0.18em]'>{formatCardNumber(paymentMethod.accountNumber)}</p>
            <div className='flex items-end justify-between gap-4'>
              <div className='min-w-0'>
                <p className='font-ios text-[10px] uppercase tracking-widest text-white/55'>Account name</p>
                <p className='mt-1 truncate font-okx text-sm'>{paymentMethod.accountName}</p>
              </div>
              <div className='text-right'>
                <p className='font-ios text-[10px] uppercase tracking-widest text-white/55'>Updated</p>
                <p className='mt-1 whitespace-nowrap font-okx text-xs'>{formatUpdatedAt(paymentMethod.updatedAt)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-2 p-3'>
        <div className=' px-3 pt-3'>
          <p className='wrap-break-word text-base font-[450]'>{tournamentLabel}</p>
          <DrawerTrigger
            type='button'
            className='rounded-sm font-thin text-sm dark:text-blue-400 text-blue-500 outline-offset-2 transition-colors hover:text-foreground'
            onClick={onView}>
            View details
          </DrawerTrigger>
        </div>

        <div className='flex items-center gap-2'>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            aria-controls={previewId}
            aria-expanded={previewOpen}
            disabled={!hasQrCode && !previewOpen}
            title={hasQrCode || previewOpen ? undefined : 'Add QR code content or an image to preview this destination'}
            onClick={onTogglePreview}>
            <Icon name={previewOpen ? 'eye-close' : 'qrcode'} className='size-5.5' />
          </Button>
          <DrawerTrigger render={<Button type='button' variant='outline' size='sm' />} onClick={onEdit}>
            Edit
          </DrawerTrigger>
        </div>
      </div>

      {previewOpen ? (
        <div id={previewId} className='border-t border-border/70 bg-muted/20 p-3 sm:p-4'>
          <PaymentQRCode paymentMethod={paymentMethod} />
        </div>
      ) : null}
    </article>
  )
}

function PaymentDestinationSummary({
  paymentMethod,
  tournamentLabel
}: {
  paymentMethod: ManualPaymentMethod
  tournamentLabel: string
}) {
  return (
    <div className='grid items-start gap-4 @2xl:grid-cols-2 @2xl:gap-x-8'>
      <QrPreview
        qrCodeContent={paymentMethod.qrCodeContent ?? ''}
        qrCodePreviewUrl={paymentMethod.qrCodeImageUrl}
        square
      />

      <div className='grid gap-3 text-sm'>
        <PaymentDetail label='Tournament' value={tournamentLabel} />
        <PaymentDetail label='Bank / EWallet' value={<PaymentBankName name={paymentMethod.bankOrEwallet} />} />
        <PaymentDetail label='Account name' value={paymentMethod.accountName} />
        <PaymentDetail label='Account number' value={paymentMethod.accountNumber} />
        <PaymentDetail label='Status' value={paymentMethod.isActive ? 'Active on entry forms' : 'Inactive'} />
      </div>
    </div>
  )
}

function QrPreview({
  qrCodeContent,
  qrCodePreviewUrl,
  square = false,
  className
}: {
  qrCodeContent: string
  qrCodePreviewUrl: string | null
  square?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-background',
        square ? 'aspect-square' : 'min-h-56',
        className
      )}>
      {qrCodeContent ? (
        <QRCodeSVG
          className={cn(
            'max-w-full rounded-lg bg-white [&_svg]:block [&_svg]:h-auto [&_svg]:w-full',
            square ? 'w-full' : 'w-52'
          )}
          options={{
            content: qrCodeContent,
            width: 220,
            height: 220,
            container: 'svg-viewbox'
          }}
        />
      ) : qrCodePreviewUrl ? (
        <Image
          src={qrCodePreviewUrl}
          alt='Manual payment QR code'
          width={320}
          height={320}
          unoptimized
          className={cn('size-full object-contain', !square && 'max-h-56 p-4')}
        />
      ) : (
        <div className='flex flex-col items-center gap-3 p-6 text-center text-muted-foreground'>
          <Icon name='file' className='size-8' />
          <p className='text-sm'>No QR code uploaded.</p>
        </div>
      )}
    </div>
  )
}

function PaymentDetail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className='rounded-lg border border-border/60 bg-muted/20 px-3 py-2'>
      <p className='font-ios text-[10px] uppercase tracking-widest text-muted-foreground'>{label}</p>
      <div className='mt-1 wrap-break-word font-medium text-foreground/85'>{value}</div>
    </div>
  )
}
