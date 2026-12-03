import { defineSchema, defineTable } from 'convex/server'
import { accountSchema } from './accounts/d'
import { adminSchema } from './admin/d'
import { eventSchema } from './events/d'
import { historySchema } from './history/d'
import { leagueSchema } from './leagues/d'
import { messagingConfigsSchema } from './messagingConfigs/d'
import { orderSchema } from './orders/d'
import { paymentMethodSchema } from './paymentMethods/d'
import { podiumAwardSchema } from './podiumAwards/d'
import { registrationSchema } from './registrations/d'
import { resendWebhookEventSchema } from './resendWebhooks/d'
import { sponsorLeadSchema } from './sponsorLeads/d'
import { subscriptionSchema, subscriptionStatusChangeSchema } from './subscriptions/d'
import { toneSchema } from './tones/d'
import { tournamentSchema } from './tournaments/d'
import { closeoutSchema, itemSchema, snapshotChunkSchema, transactionChangeSchema, transactionSchema } from './tournamentReports/d'
import { txnSchema } from './txns/d'
import { userSchema } from './users/d'

export default defineSchema({
  admin: defineTable(adminSchema).index('by_identifier', ['identifier']),
  users: defineTable(userSchema)
    .index('by_name', ['name'])
    .index('by_subject', ['subject'])
    .index('by_tokenIdentifier', ['tokenIdentifier']),
  accounts: defineTable(accountSchema).index('by_sub', ['sub']),
  leagues: defineTable(leagueSchema).index('by_userId', ['userId']).index('by_accountId', ['accountId']),
  orders: defineTable(orderSchema).index('by_refNumber', ['refNumber']),
  paymentMethods: defineTable(paymentMethodSchema)
    .index('by_kind', ['kind'])
    .index('by_kind_active', ['kind', 'isActive'])
    .index('by_kind_and_isActive_and_tournamentId', ['kind', 'isActive', 'tournamentId']),
  podiumAwards: defineTable(podiumAwardSchema)
    .index('by_tournamentId', ['tournament_id'])
    .index('by_tournamentId_awardKey_position', ['tournament_id', 'award_key', 'position']),
  history: defineTable(historySchema)
    .index('by_userId', ['userId'])
    .index('by_accountId', ['accountId'])
    .index('by_txnId', ['txnId']),
  txns: defineTable(txnSchema).index('by_userId', ['userId']).index('by_accountId', ['accountId']),
  registrations: defineTable(registrationSchema)
    .index('by_user_id', ['user_id'])
    .index('by_tournamentId', ['tournament_id'])
    .index('by_subscriptionId', ['subscription_id'])
    .index('by_ticketToken', ['ticket_token']),
  resendWebhookEvents: defineTable(resendWebhookEventSchema)
    .index('by_webhookId', ['webhookId'])
    .index('by_receivedAt', ['receivedAt'])
    .index('by_category_and_receivedAt', ['category', 'receivedAt'])
    .index('by_eventType_and_receivedAt', ['eventType', 'receivedAt']),
  sponsorLeads: defineTable(sponsorLeadSchema).index('by_tournamentId', ['tournament_id']),
  subscriptions: defineTable(subscriptionSchema)
    .index('by_user_id', ['user_id'])
    .index('by_tournamentId', ['tournament_id'])
    .index('by_userId_tournamentId', ['user_id', 'tournament_id'])
    .index('by_tournamentId_formId', ['tournament_id', 'form_id']),
  subscriptionStatusChanges: defineTable(subscriptionStatusChangeSchema).index('by_subscription_id', [
    'subscription_id'
  ]),
  tournamentReportItems: defineTable(itemSchema)
    .index('by_tournamentId', ['tournamentId'])
    .index('by_tournamentId_and_requestId', ['tournamentId', 'requestId']),
  tournamentReportTransactions: defineTable(transactionSchema)
    .index('by_tournamentId', ['tournamentId'])
    .index('by_tournamentId_and_requestId', ['tournamentId', 'requestId'])
    .index('by_statementKey', ['statementKey']),
  tournamentReportTransactionChanges: defineTable(transactionChangeSchema)
    .index('by_transactionId', ['transactionId']),
  tournamentReportCloseouts: defineTable(closeoutSchema)
    .index('by_tournamentId_and_version', ['tournamentId', 'version'])
    .index('by_tournamentId_and_requestId', ['tournamentId', 'requestId']),
  tournamentReportSnapshotChunks: defineTable(snapshotChunkSchema)
    .index('by_closeoutId_and_kind', ['closeoutId', 'kind']),
  tournaments: defineTable(tournamentSchema).index('by_tournament_id', ['id']),
  events: defineTable(eventSchema).index('by_organizer_id', ['organizer_id']),
  messagingConfigs: defineTable(messagingConfigsSchema)
    .index('by_title', ['title'])
    .index('by_intent', ['intent'])
    .index('by_group', ['group']),
  tones: defineTable(toneSchema).index('by_title', ['title'])
})
