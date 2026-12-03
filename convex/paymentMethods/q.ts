import { v } from 'convex/values'
import type { Id } from '../_generated/dataModel'
import { query } from '../_generated/server'

export const list = query({
  args: {},
  handler: async (ctx) => {
    const paymentMethods = await ctx.db.query('paymentMethods').order('desc').collect()

    return await Promise.all(
      paymentMethods.map(async (paymentMethod) => ({
        ...paymentMethod,
        qrCodeImageUrl: paymentMethod.qrCodeStorageId
          ? await ctx.storage.getUrl(paymentMethod.qrCodeStorageId as Id<'_storage'>)
          : null
      }))
    )
  }
})

export const getActiveManual = query({
  args: { tournamentSlug: v.optional(v.string()) },
  handler: async (ctx, { tournamentSlug }) => {
    const getActiveDestination = (tournamentId?: Id<'tournaments'>) =>
      ctx.db
        .query('paymentMethods')
        .withIndex('by_kind_and_isActive_and_tournamentId', (q) =>
          q.eq('kind', 'manual').eq('isActive', true).eq('tournamentId', tournamentId)
        )
        .first()

    const tournament =
      tournamentSlug === undefined
        ? null
        : await ctx.db
            .query('tournaments')
            .withIndex('by_tournament_id', (q) => q.eq('id', tournamentSlug))
            .unique()

    if (tournamentSlug !== undefined && !tournament) {
      return null
    }

    const assignedDestination = tournament ? await getActiveDestination(tournament._id) : null
    const paymentMethod = assignedDestination ?? (await getActiveDestination())

    if (!paymentMethod) {
      return null
    }

    return {
      ...paymentMethod,
      qrCodeImageUrl: paymentMethod.qrCodeStorageId
        ? await ctx.storage.getUrl(paymentMethod.qrCodeStorageId)
        : null
    }
  }
})
