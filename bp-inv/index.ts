const INVOICES = 'invoices_to_chase'
const MESSAGES = 'reminder_messages'

const text = (value) => String(value ?? '').trim()
const DAY = 24 * 60 * 60 * 1000

// Puts the invoice's own details in place of {name}, {number}, {amount}, {due} and {days}.
const fill = (words, details) => text(words).replace(/\{(name|number|amount|due|days)\}/g, (_, key) => details[key])

export default async function handler(request, ctx) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: ctx.env.TIME_ZONE || 'UTC' }).format(new Date())
  const messages = (await ctx.tables.query(MESSAGES, { limit: 50 }))
    .filter((m) => text(m.level) !== '' && text(m.message) !== '' && Number(m.days_late) >= 1)
    .sort((a, b) => Number(b.days_late) - Number(a.days_late))
  const late = { due_on: { lt: today } }
  const oldest = { order: { column: 'created_at', ascending: true }, limit: 500 }
  // Empty status means unpaid. A cleared cell can be empty text, so look for both.
  const invoices = [
    ...await ctx.tables.query(INVOICES, { filter: { status: null, ...late }, ...oldest }),
    ...await ctx.tables.query(INVOICES, { filter: { status: '', ...late }, ...oldest }),
  ]
  let prepared = 0
  for (const invoice of invoices) {
    const due = text(invoice.due_on).slice(0, 10)
    const days = Math.round((Date.parse(today) - Date.parse(due)) / DAY)
    const message = messages.find((m) => days >= Number(m.days_late))
    // Each level is prepared once for each invoice.
    if (!message || text(message.level) === text(invoice.level)) continue
    const details = { name: text(invoice.name), number: text(invoice.number), amount: text(invoice.amount), due, days: String(days) }
    await ctx.tables.update(INVOICES, { id: invoice.id }, {
      level: text(message.level),
      subject: fill(message.subject, details),
      draft: fill(message.message, details),
      reminder: 'to send',
    })
    prepared++
  }
  return Response.json({ prepared })
}
