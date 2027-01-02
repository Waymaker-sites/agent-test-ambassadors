const PARTNERS = 'partners'
const DEALS = 'partner_deals'

const text = (value) => String(value ?? '').trim().toLowerCase()

export default async function handler(request, ctx) {
  const partners = await ctx.tables.query(PARTNERS, { limit: 500 })
  const newestFirst = await ctx.tables.query(DEALS, { order: { column: 'created_at', ascending: false }, limit: 500 })
  const deals = newestFirst.reverse() // oldest first, so the first partner to register a customer keeps the claim
  const partnerOf = (deal) => partners.find((p) => text(p.code) !== '' && text(p.code) === text(deal.partner_code))

  let registered = 0
  let worked = 0
  for (const [i, deal] of deals.entries()) {
    const changes = {}
    const partner = partnerOf(deal)

    if (text(deal.stage) === '') {
      const active = partner && text(partner.status) === 'active'
      const earlier = deals.slice(0, i).find((d) =>
        text(d.customer_email) === text(deal.customer_email) && ['to review', 'approved', 'won'].includes(text(d.stage)))
      changes.stage = active ? 'to review' : 'unknown code'
      if (active) changes.partner = partner.name
      if (earlier) changes.check = `Already registered by ${earlier.partner || 'another partner'}`
      registered++
    }

    if (text(deal.stage) === 'won' && text(deal.commission) === '') {
      // agreed_value is yours. The partner's own estimate never decides what you pay.
      const value = Number(text(deal.agreed_value))
      const percent = Number(text(partner?.commission_percent))
      if (value > 0 && percent > 0) {
        changes.commission = Math.round(value * percent) / 100
        if (text(deal.payout) === '') changes.payout = 'owed' // never owed twice
        changes.check = `${percent}% of ${value}`
        worked++
      } else {
        const missing = value > 0 ? "Set this partner's commission percent" : 'Set the agreed value'
        if (deal.check !== missing) changes.check = missing
      }
    }

    if (Object.keys(changes).length > 0) {
      await ctx.tables.update(DEALS, { id: deal.id }, changes)
      Object.assign(deal, changes)
    }
  }
  return Response.json({ registered, worked })
}
