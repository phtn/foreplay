import { api } from '@/convex/_generated/api'
import type { Doc, Id } from '@/convex/_generated/dataModel'
import { requireAdminSession } from '@/lib/firebase/server-auth'
import { fetchQuery } from 'convex/nextjs'
import { PaymentsForm } from './payments-form'

export type ManualPaymentMethod = Doc<'paymentMethods'> & {
  _id: Id<'paymentMethods'>
  qrCodeImageUrl: string | null
}

export type PaymentTournament = {
  id: Id<'tournaments'>
  slug: string
  title: string
}

export const PaymentsContent = async () => {
  const { decodedToken } = await requireAdminSession()

  const [paymentMethods, tournaments] = await Promise.all([
    fetchQuery(api.paymentMethods.q.list),
    fetchQuery(api.tournaments.q.listTournaments)
  ])
  const manualPaymentMethods = paymentMethods.filter((paymentMethod) => paymentMethod.kind === 'manual')
  const tournamentOptions = tournaments
    .flatMap(({ _id, id, title }) => (id ? [{ id: _id, slug: id, title }] : []))
    .sort((a, b) => a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug))

  return (
    <PaymentsForm adminUid={decodedToken.uid} paymentMethods={manualPaymentMethods} tournaments={tournamentOptions} />
  )
}
