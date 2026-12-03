import { ConvexError, v } from 'convex/values'
import { mutation, type MutationCtx } from '../_generated/server'
import { paymentMethodSchema } from './d'

const requirePaymentAdmin = async (ctx: MutationCtx) => {
  const identity = await ctx.auth.getUserIdentity()
  if (identity?.admin !== true) {
    throw new ConvexError('Admin access is required to manage payment destinations.')
  }
}

const trimRequired = (value: string, label: string) => {
  const trimmed = value.trim()

  if (!trimmed) {
    throw new ConvexError(`${label} is required.`)
  }

  return trimmed
}

export const generateQrCodeUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requirePaymentAdmin(ctx)
    return await ctx.storage.generateUploadUrl()
  }
})

export const upsertManual = mutation({
  args: {
    id: v.optional(v.id('paymentMethods')),
    bankOrEwallet: v.string(),
    accountName: v.string(),
    accountNumber: v.string(),
    tournamentId: paymentMethodSchema.fields.tournamentId,
    qrCodeStorageId: v.optional(v.id('_storage')),
    qrCodeContent: v.optional(v.string()),
    isActive: v.boolean()
  },
  returns: v.id('paymentMethods'),
  handler: async (ctx, args) => {
    await requirePaymentAdmin(ctx)

    if (args.id && !(await ctx.db.get('paymentMethods', args.id))) {
      throw new ConvexError('Payment destination was not found. Reload the page and try again.')
    }

    if (args.tournamentId) {
      const tournament = await ctx.db.get('tournaments', args.tournamentId)
      if (!tournament?.id) {
        throw new ConvexError('Select an available tournament for this destination.')
      }
    }

    const now = Date.now()
    const payload = {
      kind: 'manual' as const,
      label: 'Manual Payments',
      bankOrEwallet: trimRequired(args.bankOrEwallet, 'Bank name or EWallet'),
      accountName: trimRequired(args.accountName, 'Account name'),
      accountNumber: trimRequired(args.accountNumber, 'Account number'),
      tournamentId: args.tournamentId,
      qrCodeContent: args.qrCodeContent?.trim() || undefined,
      isActive: args.isActive,
      updatedAt: now
    }

    if (payload.isActive && !payload.qrCodeContent) {
      throw new ConvexError('QR code content is required before activating this payment destination.')
    }

    if (args.isActive) {
      const activeManualPaymentMethods = await ctx.db
        .query('paymentMethods')
        .withIndex('by_kind_and_isActive_and_tournamentId', (q) =>
          q.eq('kind', 'manual').eq('isActive', true).eq('tournamentId', args.tournamentId)
        )
        .collect()

      await Promise.all(
        activeManualPaymentMethods
          .filter((paymentMethod) => paymentMethod._id !== args.id)
          .map((paymentMethod) =>
            ctx.db.patch('paymentMethods', paymentMethod._id, {
              isActive: false,
              updatedAt: now
            })
          )
      )
    }

    if (args.id) {
      await ctx.db.patch('paymentMethods', args.id, {
        ...payload,
        ...(args.qrCodeStorageId ? { qrCodeStorageId: args.qrCodeStorageId } : {})
      })

      return args.id
    }

    return await ctx.db.insert('paymentMethods', {
      ...payload,
      ...(args.qrCodeStorageId ? { qrCodeStorageId: args.qrCodeStorageId } : {}),
      createdAt: now
    })
  }
})
