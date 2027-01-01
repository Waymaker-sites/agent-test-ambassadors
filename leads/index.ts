const LEADS = 'inbound_leads'
const RULES = 'inbound_scoring_rules'

const text = (value) => String(value ?? '').trim().toLowerCase()

function meets(lead, rule) {
  const actual = lead[rule.field]
  const wanted = text(rule.value)
  if (wanted === '') return false // an unfinished rule never counts
  if (rule.test === 'equals') return text(actual) === wanted
  if (rule.test === 'contains') return text(actual).includes(wanted)
  if (rule.test === 'at_least') return text(actual) !== '' && Number(actual) >= Number(wanted)
  return false
}

export default async function handler(request, ctx) {
  const needed = Number(ctx.env.QUALIFY_AT || 50)
  const rules = await ctx.tables.query(RULES, { limit: 500 })
  // No rules would mark every lead "nurture". Leave them unscored until there are some.
  if (rules.length === 0) return Response.json({ scored: 0, note: 'No scoring rules yet' })

  const leads = await ctx.tables.query(LEADS, { order: { column: 'created_at', ascending: false }, limit: 500 })
  let scored = 0
  for (const lead of leads.filter((row) => !row.status)) {
    const met = rules.filter((rule) => meets(lead, rule))
    const score = met.reduce((sum, rule) => sum + Number(rule.points || 0), 0)
    await ctx.tables.update(LEADS, { id: lead.id }, {
      score,
      reasons: met.map((rule) => rule.label).join(', ') || 'No rules met',
      status: score >= needed ? 'qualified' : 'nurture',
    })
    scored++
  }
  return Response.json({ scored })
}
