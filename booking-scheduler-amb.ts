const ZONE = 'Australia/Sydney' // every time in this app is in this time zone
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
/** A moment, as "2027-01-31 09:30" on the clock in ZONE. */
const local = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'short' }).format(ms)
/** A date and time on that clock, as an exact moment. */
function moment(on: string, at: string) { const want = Date.parse(`${on}T${at}:00Z`); let t = want; for (let i = 0; i < 2; i++) t += want - Date.parse(`${local(t).replace(' ', 'T')}:00Z`); return new Date(t).toISOString() }
/** The times nobody has taken, for up to 7 days from a date. */
async function freeTimes(ctx: any, type: any, from: string) {
  const dates = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10)), now = Date.now()
  const first = local(now + (type.notice ?? 0) * 36e5), last = local(now + (type.ahead ?? 60) * 864e5).slice(0, 10)
  const [hours, away, taken] = await Promise.all([ctx.tables.query('booking_hours', { filter: { person: type.person }, limit: 500 }), ctx.tables.query('booking_away', { filter: { person: type.person }, limit: 500 }), ctx.tables.query('bookings', { filter: { person: type.person, on: dates, status: 'booked' }, limit: 500 })])
  return dates.map((on) => {
    const times = new Set<string>(), busy = taken.filter((b: any) => b.on === on)
    if (on <= last && taken.length < 500 && !away.some((a: any) => a.from <= on && on <= a.to)) for (const h of hours.filter((x: any) => x.day === DAYS[new Date(`${on}T00:00:00Z`).getUTCDay()])) {
      for (let s = mins(h.from); s + type.minutes <= mins(h.to); s += type.minutes + (type.gap ?? 0)) {
        const end = s + type.minutes + (type.gap ?? 0)
        if (`${on} ${clock(s)}` >= first && !busy.some((b: any) => s < mins(b.end) + (type.gap ?? 0) && mins(b.at) < end)) times.add(clock(s))
      }
    }
    return { on, times: [...times].sort() }
  })
}
const OWN = { member: 'own', admin: 'all' }
const APP = {
  people: 'booking_people', history: 'booking_history', counters: 'booking_counters', visits: 'booking_visits',
  roles: ['member', 'admin'],
  tables: {
    booking_types: {
      one: 'type of booking', title: 'name',
      fields: { name: { label: 'Name', required: true, max: 100 }, about: { label: 'What it is for', long: true, max: 1000 }, person: { label: 'Who it is with', type: 'person', required: true }, minutes: { label: 'How many minutes', type: 'number', required: true, min: 5, max: 480, step: 5, start: 30 }, gap: { label: 'Minutes free after each one', type: 'number', min: 0, max: 240, step: 5, start: 0 }, notice: { label: 'Hours of notice you need', type: 'number', min: 0, max: 720, step: 1, start: 4 }, ahead: { label: 'How many days ahead people can book', type: 'number', min: 1, max: 365, step: 1, start: 60 }, place: { label: 'Place, or a call link', max: 500 }, active: { label: 'Open for booking', type: 'yesno', start: true } },
      see: { member: 'all', admin: 'all' }, add: ['admin'], change: { admin: 'all' }, remove: { admin: 'all' },
    },
    booking_hours: {
      one: 'set of hours', title: 'day', owner: 'person', ownerName: 'person_name',
      fields: { day: { label: 'Day', required: true, options: [...DAYS.slice(1), DAYS[0]] }, from: { label: 'From', type: 'time', required: true }, to: { label: 'To', type: 'time', required: true } }, shown: { person_name: { label: 'Who' } },
      work: (r: any) => { if (r.from >= r.to) throw new Refuse(400, 'The end must be after the start.'); return {} },
      see: OWN, add: ['member', 'admin'], change: OWN, remove: OWN,
    },
    booking_away: {
      one: 'time away', title: 'from', owner: 'person', ownerName: 'person_name',
      fields: { from: { label: 'First day', type: 'date', required: true }, to: { label: 'Last day', type: 'date', required: true }, why: { label: 'Note (only your team sees it)', max: 200 } }, shown: { person_name: { label: 'Who' } },
      work: (r: any) => { if (r.from > r.to) throw new Refuse(400, 'The last day must be on or after the first.'); return {} },
      see: OWN, add: ['member', 'admin'], change: OWN, remove: OWN,
    },
    bookings: {
      one: 'booking', title: 'name', start: 'booked', owner: 'person', given: true, statuses: { booked: 'Booked', done: 'Done', missed: 'Did not come', cancelled: 'Cancelled' },
      fields: { type: { label: 'Booking', type: 'link', table: 'booking_types', required: true }, on: { label: 'Date', type: 'date', required: true }, at: { label: 'Time', type: 'time', required: true }, name: { label: 'Name', ask: 'Your name', required: true, max: 200 }, email: { label: 'Email', ask: 'Your email', required: true, max: 200, kind: 'email' }, phone: { label: 'Phone', ask: 'Your phone', max: 40, kind: 'tel' }, about: { label: 'What they told us', ask: 'Anything we should know?', long: true, max: 2000 } },
      shown: { end: { label: 'Ends' }, cancelled_why: { label: 'Why it was cancelled' } }, extra: { starts: 'The exact start, for calendars', ends: 'The exact end, for calendars', place: 'Place, or a call link, copied when booked', what: 'The type of booking, copied when booked' },
      see: OWN, add: [], change: {}, remove: { admin: 'all', when: ['done', 'missed', 'cancelled'] }, // people book on the public page, which checks the time is free
      moves: { done: { label: 'Done', from: ['booked'], to: 'done', by: OWN }, missed: { label: 'Did not come', from: ['booked'], to: 'missed', by: OWN }, cancel: { label: 'Cancel', from: ['booked'], to: 'cancelled', by: OWN, reason: 'cancelled_why' } },
    },
  },
  open: {
    list: { types: { table: 'booking_types', when: { active: true }, fields: ['name', 'about', 'minutes'] } },
    find: {
      times: async (ctx: any, body: any) => {
        const from = String(body.from ?? ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || Number.isNaN(Date.parse(from))) throw new Refuse(400, 'That is not a date.')
        const type = (await ctx.tables.query('booking_types', { filter: { id: String(body.type ?? ''), active: true }, limit: 1 }))[0]; if (!type) throw new Refuse(404, 'That was not found.')
        return { zone: ZONE, today: local(Date.now()).slice(0, 10), days: await freeTimes(ctx, type, from) }
      },
    },
    send: {
      book: {
        table: 'bookings', fields: ['type', 'on', 'at', 'name', 'email', 'phone', 'about'], needs: { type: { active: true } }, link: true, perPerson: 5, perHour: 120, turn: 'bookings',
        check: (v: any, to: any) => { const end = clock(mins(v.at) + to.minutes); return { person: to.person, end, what: to.name, place: to.place ?? null, starts: moment(v.on, v.at), ends: moment(v.on, end) } },
        free: async (ctx: any, r: any) => { const type = (await ctx.tables.query('booking_types', { filter: { id: r.type, active: true }, limit: 1 }))[0]; if (!type || !(await freeTimes(ctx, type, r.on))[0].times.includes(r.at)) throw new Refuse(409, 'That time is no longer free. Please choose another.') },
      },
    },
    link: { booking: { table: 'bookings', fields: ['what', 'on', 'at', 'end', 'starts', 'ends', 'place', 'name', 'status', 'cancelled_why'], moves: { cancel: { label: 'Cancelled by the person who booked', from: ['booked'], to: 'cancelled' } } } },
  },
}

// ---- The rules engine. The same in every Waymaker app Blueprint: change APP above, not this. ----
const AUTH = 'https://auth.waymakerone.com/context/auth/validate'
class Refuse extends Error { constructor(public status: number, message: string) { super(message) } }
const today = () => new Date().toISOString()

/** Who is asking. Access follows the Waymaker ID, never the email: an email here is only for people to read. */
async function whoIs(request: any, ctx: any) {
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  if (!token) throw new Refuse(401, 'Please sign in.')
  const res = await fetch(`${AUTH}?app_id=${encodeURIComponent(ctx.env.APP_ID)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
  if (res?.status === 401) throw new Refuse(401, 'Please sign in again.')
  if (!res?.ok) throw new Refuse(503, 'We could not check your sign-in. Please try again.')
  const user = (await res.json())?.user
  if (!user?.id) throw new Refuse(401, 'Please sign in again.')
  const rows = await ctx.tables.query(APP.people, { filter: { user_id: user.id }, limit: 10 })
  if (rows.length === 0) {
    const added = await ctx.tables.insert(APP.people, { user_id: user.id, name: user.name ?? '', email: user.email ?? '', role: '' })
    if (!added?.id) throw new Error('not added')
  }
  // Two rows for one person must agree, or nobody can tell which one is meant.
  const roles = [...new Set(rows.map((r: any) => String(r.role ?? '').trim().toLowerCase()))]
  const role = roles.length === 1 && APP.roles.includes(roles[0] as string) ? roles[0] as string : ''
  const party = APP.party && new Set(rows.map((r: any) => r[APP.party])).size === 1 ? rows[0][APP.party] || '' : '' // which client, for an app that has clients
  return { id: user.id as string, name: String(user.name || user.email || 'Someone'), role, party }
}

const ASKED = { ask: { label: 'Each question', required: true, max: 300 }, kind: { label: 'The type of answer', required: true, options: ['Short answer', 'Long answer', 'Email', 'Number', 'Date', 'Yes or no', 'Choose one', 'Choose any', 'Out of 5', '0 to 10'] }, options: { label: 'The choices', max: 3000 }, required: { label: 'Needs an answer', type: 'yesno' } }
const LINE = { what: { label: 'Each line', required: true, max: 300 }, qty: { label: 'How many', type: 'number', required: true, min: 0, max: 1e6 }, price: { label: 'Price', type: 'number', required: true, min: -1e9, max: 1e9 } }

/** Keeps only the columns a person may fill in, each checked. Anything else is refused, not ignored. */
function clean(table: any, input: any, whole: boolean) {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(input ?? {})) if (!(key in table.fields)) throw new Refuse(400, `${key} can't be set here.`)
  for (const [key, rule] of Object.entries<any>(table.fields)) {
    if (!whole && !(key in (input ?? {}))) continue
    if (!whole && rule.once) throw new Refuse(400, `${rule.label} can't be changed.`)
    const raw = input?.[key]
    const empty = raw === undefined || raw === null || String(raw).trim() === ''
    if (empty) { if (rule.required) throw new Refuse(400, `${rule.label} is needed.`); out[key] = null; continue }
    if (rule.type === 'number') {
      const n = Number(raw)
      if (!Number.isFinite(n) || n < (rule.min ?? -1e12) || n > (rule.max ?? 1e12)) throw new Refuse(400, `${rule.label} must be a number${rule.min !== undefined ? ` of at least ${rule.min}` : ''}.`)
      out[key] = n
    } else if (rule.type === 'date') {
      const s = String(raw); const d = new Date(`${s}T00:00:00Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Refuse(400, `${rule.label} must be a date.`)
      out[key] = s
    } else if (rule.type === 'lines') { // what was sold: kept as text in one column
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) throw new Refuse(400, `${rule.label} needs between 1 and 100 lines.`)
      out[key] = JSON.stringify(raw.map((l: any) => clean({ fields: LINE }, l, true)))
    } else if (rule.type === 'time') {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw))) throw new Refuse(400, `${rule.label} must be a time, such as 09:30.`)
      out[key] = String(raw)
    } else if (rule.type === 'questions') { // what a form or survey asks: kept as text in one column
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) throw new Refuse(400, 'Add between 1 and 50 questions.')
      out[key] = JSON.stringify(raw.map((q: any) => {
        const { ask, kind, options, required } = clean({ fields: ASKED }, { ask: q?.ask, kind: q?.kind, options: q?.options, required: q?.required === true }, true) as any, list = String(options ?? '').split('\n').map((o) => o.trim()).filter(Boolean)
        if (/^Choose/.test(kind) && (list.length < 2 || list.length > 30)) throw new Refuse(400, `"${ask}" needs between 2 and 30 choices, one on each line.`)
        return { ask, kind, options: list.join('\n'), required }
      }))
    } else if (rule.type === 'yesno') {
      if (typeof raw !== 'boolean') throw new Refuse(400, `${rule.label} must be yes or no.`)
      out[key] = raw
    } else {
      const s = String(raw).trim()
      if (rule.options && !rule.options.includes(s)) throw new Refuse(400, `${rule.label} isn't one of the choices.`)
      if (s.length > (rule.max ?? 500)) throw new Refuse(400, `${rule.label} is too long.`)
      out[key] = s
    }
  }
  return out
}

// What a file really is, from its first bytes. A name or a claimed type proves nothing.
const KINDS: [string, string, (b: Uint8Array) => boolean][] = [
  ['image/jpeg', 'jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', 'png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['image/webp', 'webp', (b) => text(b, 0, 4) === 'RIFF' && text(b, 8, 12) === 'WEBP'],
  ['application/pdf', 'pdf', (b) => text(b, 0, 5) === '%PDF-'],
]
const text = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to))
function fileFrom(data: unknown) {
  let bytes: Uint8Array
  if (typeof data !== 'string' || data.length > 5_700_000) throw new Refuse(400, 'The file must be 4 MB or smaller.')
  try { bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) } catch { throw new Refuse(400, 'That file could not be read.') }
  if (bytes.length > 4 * 1024 * 1024) throw new Refuse(400, 'The file must be 4 MB or smaller.')
  const kind = KINDS.find(([, , is]) => is(bytes))
  if (!kind) throw new Refuse(400, 'Please choose a JPG, PNG, WebP or PDF.')
  return { bytes, type: kind[0], ext: kind[1] }
}
function base64(b: Uint8Array) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }

/** Everyone with access, by name, to choose from. Never their email or their role. Clients are never listed: one must not learn of another. */
async function team(ctx: any) {
  const rows = await ctx.tables.query(APP.people, { limit: 500 }), role = (r: any) => String(r.role ?? '').trim().toLowerCase()
  return rows.filter((r: any) => APP.roles.includes(role(r)) && role(r) !== APP.partyRole).map((r: any) => ({ id: r.user_id, name: r.name || 'No name' }))
}

/** A link must name a record this person can see, and a person must have access. Otherwise it is refused. */
async function checkLinks(ctx: any, fields: any, values: any, me: any) {
  for (const [key, rule] of Object.entries<any>(fields)) {
    if (values[key] == null) continue
    if (rule.type === 'link') {
      const to = await findRow(ctx, (APP.tables as any)[rule.table], rule.table, values[key], me).catch((e) => { throw e instanceof Refuse ? new Refuse(400, `${rule.label} was not found.`) : e })
      for (const [mine, theirs] of Object.entries<string>(rule.copies ?? {})) values[mine] = to[theirs] ?? null // such as whose project it is
      if (rule.when && !rule.when.includes(to.status)) throw new Refuse(409, `That can't be used while it is ${to.status}.`)
    }
    if (rule.type === 'person' && !(await team(ctx)).some((p: any) => p.id === values[key])) throw new Refuse(400, `${rule.label} was not found.`)
  }
}

/** The next number. Only one caller can move the counter on from a number, so no two records share one. */
async function nextNumber(ctx: any, name: string, rule: any) {
  for (let i = 0; i < 30; i++) {
    const rows = await ctx.tables.query(APP.counters, { filter: { name }, limit: 2 })
    if (rows.length !== 1 || !Number.isInteger(rows[0].next)) throw new Refuse(500, `The counters table needs one row named ${name}, with a whole number in next.`)
    const won = await ctx.tables.update(APP.counters, { id: rows[0].id, next: rows[0].next }, { next: rows[0].next + 1 }).catch(() => [])
    if (won?.length) return `${rule.prefix}${String(rows[0].next).padStart(4, '0')}`
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 100))
  }
  throw new Refuse(409, 'Many people are adding at once. Please try again.')
}

/** What happened to a record, written by the app. If this fails the change still stands. */
async function note(ctx: any, name: string, id: string, what: string, me: any, more = '') {
  if (APP.history) await ctx.tables.insert(APP.history, { record: id, kind: name, what, more, who: me.name, at: today() }).catch((e: any) => console.error('history not written', e?.name))
}

/** Leaves out the columns this role may not see. */
const without = (row: any, table: any, role: string) => Object.fromEntries(Object.entries(row).filter(([k]) => !table.hidden?.[role]?.includes(k)))
/** The columns the app knows. One you add in Commander later, such as a private note, is never sent to anyone. Nor is a link's fingerprint. */
const columnsOf = (t: any) => new Set<string>(['id', 'added', ...Object.keys({ ...t.fields, ...t.shown, ...t.extra }), ...(t.start ? ['status'] : []), ...[t.file, t.party, t.owner, t.ownerName].filter(Boolean),
  ...Object.values<any>(t.moves ?? {}).flatMap((m) => [...Object.keys({ ...m.fields, ...m.clear }), m.reason, m.stampBy, m.stampAt].filter(Boolean))])
/** A row as this person may see it. A client is never sent another person's Waymaker ID. */
function shown(row: any, name: string, me: any) {
  const table = (APP.tables as any)[name], known = columnsOf(table), out: any = without(Object.fromEntries(Object.entries(row).filter(([k]) => known.has(k))), table, me.role)
  if (me.role === APP.partyRole && table.owner && out[table.owner] !== me.id) out[table.owner] = null
  return out
}

/** What the page needs to draw its forms and buttons. The rules are still checked here, every time. */
function shape(role: string) {
  return Object.fromEntries(Object.entries<any>(APP.tables).filter(([, t]) => reach(t.see, role) !== 'none').map(([name, t]) => [name, {
    one: t.one, title: t.title, fields: without(t.fields, t, role), shown: without(t.shown ?? {}, t, role), owner: t.owner, statuses: t.statuses, file: t.file, reads: !!t.reader, of: t.of, during: t.during, canAdd: !!t.add?.includes(role), link: reach(t.link, role),
    change: { who: reach(t.change, role), when: t.change?.when }, remove: { who: reach(t.remove, role), when: t.remove?.when },
    moves: Object.fromEntries(Object.entries<any>(t.moves ?? {}).filter(([, m]) => reach(m.by, role) !== 'none').map(([k, m]) => [k, { label: m.label, from: m.from, who: reach(m.by, role), notOwn: m.notOwn, reason: m.reason && (m.ask ?? 'Why?'), fields: m.fields }])),
  }]))
}

/** Reading a picture uses the organization's AI credits, so each person has a daily limit. */
async function countRead(ctx: any, me: any) {
  const day = today().slice(0, 10)
  // Written first, then counted: requests sent together all count each other, so none slips past the limit.
  const mark = await ctx.tables.insert(APP.reads, { user_id: me.id, day })
  if (!mark?.id) throw new Error('not counted')
  const marks = await ctx.tables.query(APP.reads, { filter: { user_id: me.id }, limit: 500 })
  if (marks.filter((m: any) => m.day === day).length > APP.readsPerDay) {
    await ctx.tables.delete(APP.reads, { id: mark.id })
    throw new Refuse(429, `You have read ${APP.readsPerDay} pictures today. Please fill in the form.`)
  }
  if (marks.some((m: any) => m.day !== day)) await ctx.tables.delete(APP.reads, { user_id: me.id, day: { neq: day } })
}

const reach = (rule: any, role: string) => rule?.[role] ?? 'none' // 'all', 'own', 'theirs' (their client's) or 'none'
const isOwn = (table: any, row: any, me: any) => !!table.owner && row[table.owner] === me.id
/** Whether a rule reaches this row. */
const within = (r: string, table: any, row: any, me: any) => r === 'all' || (r === 'own' && isOwn(table, row, me)) || (r === 'theirs' && !!me.party && row[table.party] === me.party)

async function findRow(ctx: any, table: any, name: string, id: unknown, me: any) {
  const row = typeof id === 'string' && id ? (await ctx.tables.query(name, { filter: { id, ...(table.only?.[me.role] ?? {}) }, limit: 1 }))[0] : undefined
  // One answer for "no such row" and "not yours", so nobody can find out what exists.
  if (!row || !within(reach(table.see, me.role), table, row, me)) throw new Refuse(404, 'That was not found.')
  return row
}

function mayChange(table: any, row: any, me: any, rule: any) {
  if (!within(reach(rule, me.role), table, row, me)) throw new Refuse(403, 'You are not allowed to do that.')
  if (rule.when && !rule.when.includes(row.status)) throw new Refuse(409, `This is ${row.status}, so it can't be changed.`)
}

/** Some rows are fixed once what they belong to moves on, such as who signs a document that has been sent. */
async function stillOpen(ctx: any, table: any, row: any) {
  if (!table.during) return
  const { key, when } = table.during, over = (await ctx.tables.query(table.fields[key].table, { filter: { id: String(row[key] ?? '') }, limit: 1 }))[0]
  if (!over || !when.includes(over.status)) throw new Refuse(409, `That can't be changed now${over ? `: it is ${over.status}` : ''}.`)
}

async function run(body: any, ctx: any, me: any) {
  const { action, table: name, id, values, move } = body ?? {}
  if (action === 'me') return { name: me.name, role: me.role, id: me.id, ...(me.role ? { tables: shape(me.role) } : {}) }
  if (!me.role) throw new Refuse(403, 'You are on the list, and waiting for an admin to give you access.')
  if (action === 'team') return { rows: me.role === APP.partyRole ? [] : await team(ctx) } // a client chooses nobody, so is told of nobody
  const full = Object.hasOwn(APP.tables, name) ? (APP.tables as any)[name] : null
  if (!full) throw new Refuse(404, 'That was not found.')
  const table = { ...full, fields: without(full.fields, full, me.role) } // a column someone can't see, they can't set

  if (action === 'shared') { // a few columns everyone may see, such as who is away
    if (!table.shared) throw new Refuse(404, 'That was not found.')
    const rows = await ctx.tables.query(name, { filter: { status: table.shared.when }, order: { column: 'created_at', ascending: false }, limit: 500 })
    return { rows: rows.map((r: any) => Object.fromEntries(table.shared.fields.map((f: string) => [f, r[f]]))) }
  }
  if (action === 'list') {
    const sees = reach(table.see, me.role)
    if (sees === 'none') throw new Refuse(403, 'You are not allowed to see this.')
    if (sees === 'theirs' && !me.party) return { rows: [], all: true }
    if (table.of) await findRow(ctx, (APP.tables as any)[table.fields[table.of].table], table.fields[table.of].table, body.of, me) // such as one chat's messages
    const mine = { ...(table.of ? { [table.of]: body.of } : {}), ...(table.only?.[me.role] ?? {}), ...(sees === 'own' ? { [table.owner]: me.id } : sees === 'theirs' ? { [table.party]: me.party } : {}) }
    const rows: any[] = []
    let after = ''
    for (let page = 0; page < 20; page++) { // 10,000 rows
      const got = await ctx.tables.query(name, { filter: { ...mine, ...(after ? { id: { gt: after } } : {}) }, order: { column: 'id', ascending: true }, limit: 500 })
      rows.push(...got.map((r: any) => shown(r, name, me)))
      if (got.length < 500) return { rows, all: true }
      after = got[got.length - 1].id
    }
    return { rows, all: false }
  }
  if (action === 'add') {
    if (!table.add?.includes(me.role)) throw new Refuse(403, 'You are not allowed to do that.')
    if (table.single && (await ctx.tables.query(name, { filter: { [table.owner]: me.id }, limit: 1 })).length) throw new Refuse(409, 'You already have one. Change that one.')
    const record: any = { ...clean(table, values, true), ...(table.also ?? {}), ...(table.start ? { status: table.start } : {}), added: today() }
    if (table.owner && !table.given) { record[table.owner] = me.id; if (table.ownerName) record[table.ownerName] = me.name }
    await checkLinks(ctx, table.fields, record, me)
    if (table.work) Object.assign(record, table.work(record))
    if (table.number) record.number = await nextNumber(ctx, name, table.number)
    const row = await ctx.tables.insert(name, record)
    // Added first, then counted, so two sent together can't both stay.
    if (table.single && (await ctx.tables.query(name, { filter: { [table.owner]: me.id }, limit: 2 })).length > 1) { await ctx.tables.delete(name, { id: row.id }); throw new Refuse(409, 'You can have only one. Please reload.') }
    // Sent while this was being added? Then it is too late, and it goes again.
    await stillOpen(ctx, table, row).catch(async (e) => { await ctx.tables.delete(name, { id: row.id }); throw e })
    await note(ctx, name, row.id, 'Added', me)
    if (table.then) { // such as marking a chat as answered
      const to = table.fields[table.then.key].table, set = table.then.set(me, record)
      if (set) await ctx.tables.update(to, { id: record[table.then.key], ...(table.then.when ? { status: table.then.when } : {}) }, set)
      if (set && table.then.first) await ctx.tables.update(to, { id: record[table.then.key], [table.then.first]: null }, { [table.then.first]: today() }) // kept from the first time only
    }
    return { row: shown(row, name, me) }
  }

  if (action === 'read') { // suggests values from a picture. It saves nothing: the person checks them first
    if (!table.reader || !table.add?.includes(me.role)) throw new Refuse(404, 'That was not found.')
    if (!ctx.ai?.edge) throw new Refuse(501, 'Reading a picture is not available for your organization yet. Please fill in the form.')
    const f = fileFrom(body.data)
    if (f.type === 'application/pdf') throw new Refuse(400, 'Only a picture can be read. Please fill in the form for a PDF.')
    await countRead(ctx, me)
    const answer = await ctx.ai.edge.vision({ prompt: table.reader, images: [f.bytes.buffer], maxTokens: 500, temperature: 0 }).catch(() => { throw new Refuse(502, 'The picture could not be read. Please fill in the form.') })
    let found: any = {}
    try { found = JSON.parse(String(answer.text).match(/\{[\s\S]*\}/)?.[0] ?? '{}') } catch { /* no suggestions */ }
    const values: any = {}
    for (const key of Object.keys(table.fields)) if (found?.[key] != null) try { Object.assign(values, clean({ fields: { [key]: table.fields[key] } }, { [key]: found[key] }, false)) } catch { /* leave that one blank */ }
    return { values }
  }

  const row = await findRow(ctx, table, name, id, me)
  // The status is part of the filter, so a change made meanwhile by someone else stops this one.
  const same = { id: row.id, ...(table.start ? { status: row.status } : {}) }
  if (action === 'change') {
    mayChange(table, row, me, table.change); await stillOpen(ctx, table, row)
    const patch = clean(table, values, false)
    if (Object.keys(patch).length === 0) throw new Refuse(400, 'Nothing to change.')
    for (const [key, rule] of Object.entries<any>(table.fields)) if (rule.type === 'link' && rule.table === name && patch[key] === row.id) throw new Refuse(400, `${rule.label} can't be the same record.`)
    await checkLinks(ctx, table.fields, patch, me)
    if (table.work) Object.assign(patch, table.work({ ...row, ...patch }))
    const done = one(await ctx.tables.update(name, same, patch))
    // Sent while this was being changed? Then it goes back to what was sent.
    await stillOpen(ctx, table, row).catch(async (e) => { await ctx.tables.update(name, { id: row.id }, Object.fromEntries(Object.keys(patch).map((k) => [k, row[k] ?? null]))); throw e })
    await note(ctx, name, row.id, 'Changed', me)
    return { row: shown(done.row, name, me) }
  }
  if (action === 'link') { // a new private link for someone outside. The one before stops working
    if (!table.link || !within(reach(table.link, me.role), table, row, me)) throw new Refuse(403, 'You are not allowed to do that.')
    const link = newLink(); one(await ctx.tables.update(name, same, { link_hash: await sha(link) })); await note(ctx, name, row.id, 'Made a private link', me)
    return { link }
  }
  if (action === 'history') {
    // Not for a client. And someone who was handed a thing doesn't learn who had it before.
    if (!APP.history || me.role === APP.partyRole || (table.given && reach(table.see, me.role) !== 'all')) throw new Refuse(404, 'That was not found.')
    const rows = await ctx.tables.query(APP.history, { filter: { record: row.id }, order: { column: 'created_at', ascending: false }, limit: 200 })
    return { rows: rows.map((r: any) => Object.fromEntries(['id', 'record', 'kind', 'what', 'more', 'who', 'at'].map((k) => [k, r[k] ?? null]))) }
  }
  if (action === 'remove') {
    mayChange(table, row, me, table.remove); await stillOpen(ctx, table, row)
    const takes: string[] = table.takes ?? [] // what goes with it, such as a ticket's messages
    for (const [other, t] of Object.entries<any>(APP.tables)) if (!takes.includes(other)) for (const [key, rule] of Object.entries<any>(t.fields)) {
      if (rule.type === 'link' && rule.table === name && (await ctx.tables.query(other, { filter: { [key]: row.id }, limit: 1 })).length) throw new Refuse(409, "Other records use this, so it can't be deleted.")
    }
    const gone = await ctx.tables.delete(name, same)
    if (!gone.deleted) throw new Refuse(409, 'Someone else changed this. Please reload.')
    // Sent while this was being deleted? Then it is put back, with its link.
    await stillOpen(ctx, table, row).catch(async (e) => { const { id: _, created_at: __, updated_at: ___, ...back } = row; await ctx.tables.insert(name, back); throw e })
    for (const other of takes) for (const [key, rule] of Object.entries<any>((APP.tables as any)[other].fields)) if (rule.type === 'link' && rule.table === name) await ctx.tables.delete(other, { [key]: row.id })
    if (table.file && row[table.file]) await ctx.storage.bucket(APP.bucket).delete(row[table.file])
    await note(ctx, name, row.id, 'Deleted', me)
    return { removed: true }
  }
  if (table.file && action === 'attach') {
    mayChange(table, row, me, table.change)
    const f = fileFrom(body.data)
    const key = `${name}/${row.id}/${crypto.randomUUID()}.${f.ext}`
    const bucket = ctx.storage.bucket(APP.bucket)
    await bucket.put(key, f.bytes, { contentType: f.type })
    const saved = await ctx.tables.update(name, same, { [table.file]: key })
    if (!saved?.length) await bucket.delete(key)
    const done = one(saved)
    if (row[table.file]) await bucket.delete(row[table.file])
    return { row: shown(done.row, name, me) }
  }
  if (table.file && action === 'file') {
    const found = row[table.file] ? await ctx.storage.bucket(APP.bucket).get(row[table.file]) : null
    if (!found) throw new Refuse(404, 'That was not found.')
    const f = fileFrom(base64(new Uint8Array(await found.arrayBuffer())))
    return { type: f.type, data: base64(f.bytes) }
  }
  if (action === 'move') {
    const step = Object.hasOwn(table.moves ?? {}, move) ? table.moves[move] : null
    if (!step) throw new Refuse(404, 'That was not found.')
    if (!within(reach(step.by, me.role), table, row, me)) throw new Refuse(403, 'You are not allowed to do that.')
    if (step.notOwn && isOwn(table, row, me)) throw new Refuse(403, "You can't do that to your own. Ask someone else.")
    if (!step.from.includes(row.status)) throw new Refuse(409, `This is already ${row.status}.`)
    const patch: any = { ...(step.clear ?? {}), status: step.to }
    if (step.reason) {
      const why = String(body.reason ?? '').trim()
      if (!why || why.length > 500) throw new Refuse(400, 'Please say why, in up to 500 characters.')
      patch[step.reason] = why
    }
    if (step.stampBy) patch[step.stampBy] = me.name
    if (step.stampAt) patch[step.stampAt] = today()
    if (step.fields) { const given = clean({ fields: step.fields }, values, true); await checkLinks(ctx, step.fields, given, me); Object.assign(patch, given) }
    if (step.check) Object.assign(patch, await step.check(ctx, row))
    const done = one(await ctx.tables.update(name, same, patch))
    const said = await Promise.all(Object.entries<any>(step.fields ?? {}).filter(([k]) => patch[k] != null).map(async ([k, r]) => r.type === 'person' ? (await team(ctx)).find((p: any) => p.id === patch[k])?.name : r.type === 'link' ? '' : String(patch[k])))
    await note(ctx, name, row.id, step.label ?? move, me, [step.reason && patch[step.reason], ...said].filter(Boolean).join('. '))
    return { row: shown(done.row, name, me) }
  }
  throw new Refuse(404, 'That was not found.')
}
const one = (rows: any[]) => { if (!rows?.length) throw new Refuse(409, 'Someone else changed this. Please reload.'); return { row: rows[0] } }

export default async function handler(request: any, ctx: any) {
  // Without these two, nobody can be checked and no page may read the answers, so everyone is refused.
  if (!/^https:\/\/[^/]+$/.test(ctx.env.SITE ?? '') || !ctx.env.APP_ID) return Response.json({ error: "This app isn't set up yet." }, { status: 500 })
  const headers = {
    'Access-Control-Allow-Origin': ctx.env.SITE,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  try {
    if (request.method !== 'POST') throw new Refuse(405, 'Not allowed.')
    const body = await request.json().catch(() => { throw new Refuse(400, 'That could not be read.') })
    if (String(body?.action).startsWith('open.')) return Response.json(await openDoor(body, ctx), { headers })
    const me = await whoIs(request, ctx)
    return Response.json(await run(body, ctx, me), { headers })
  } catch (e) {
    if (e instanceof Refuse) return Response.json({ error: e.message }, { status: e.status, headers })
    console.error('request failed', (e as Error)?.name) // never the person's data
    return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500, headers })
  }
}

// ---- What anyone may do without signing in. Only what APP.open names, and only the columns it names. ----
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
/** A private link: 256 random bits. Only its fingerprint is kept, so nobody can read a working link from the tables. */
const newLink = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Stops a flood. Each request is written down first, then counted, so requests sent together can't slip past. */
async function slow(ctx: any, kind: string, perPerson: number, perHour: number) {
  const hour = today().slice(0, 13), who = (await sha(`${ctx.env.APP_ID} ${hour} ${ctx.request?.ip ?? 'unknown'}`)).slice(0, 32) // a code made from the address, not the address. It is for counting, not for hiding: the addresses could be tried one by one, and the Ambassador's own log keeps them
  const mark = await ctx.tables.insert(APP.visits, { kind, who, hour })
  if (!mark?.id) throw new Error('not counted')
  const rows = await ctx.tables.query(APP.visits, { filter: { kind, hour }, limit: 500 })
  if (rows.length > perHour || rows.filter((r: any) => r.who === who).length > perPerson) { await ctx.tables.delete(APP.visits, { id: mark.id }); throw new Refuse(429, 'That is a lot of requests. Please try again in an hour.') }
  if (Math.random() < 0.1) await ctx.tables.delete(APP.visits, { hour: { neq: hour } })
}
const only = (row: any, fields: string[]) => Object.fromEntries(['id', ...fields].map((f) => [f, row[f] ?? null]))

async function openDoor(body: any, ctx: any) {
  const doors: any = (APP as any).open, name = String(body.name ?? ''), pickDoor = (kind: string) => doors[kind] && Object.hasOwn(doors[kind], name) ? doors[kind][name] : null, none = () => new Refuse(404, 'That was not found.')
  if (body.action === 'open.list') { // such as open jobs, or published articles
    const d = pickDoor('list'); if (!d) throw none()
    const rows = await ctx.tables.query(d.table, { filter: { ...(typeof d.when === 'function' ? d.when() : d.when ?? {}), ...(d.byId ? { id: String(body.id ?? '') } : {}) }, limit: d.byId ? 1 : 500 })
    if (d.byId && !rows.length) throw none()
    return { rows: rows.map((r: any) => only(r, d.fields)) }
  }
  if (body.action === 'open.find') { // worked out by the app, such as free times
    const find = pickDoor('find'); if (!find) throw none()
    return await find(ctx, body)
  }
  if (body.action === 'open.form') { // what to ask for
    const d = pickDoor('send'); if (!d) throw none()
    return { fields: Object.fromEntries(d.fields.map((f: string) => { const r = (APP.tables as any)[d.table].fields[f]; return [f, { ...r, label: r.ask ?? r.label }] })), file: d.file ?? null }
  }
  if (body.action === 'open.send') { // such as an application, or an answer
    const d = pickDoor('send'); if (!d) throw none()
    if (body.website) return { sent: true } // a box people never see. Only a robot fills it in
    const table = (APP.tables as any)[d.table], values = clean({ fields: Object.fromEntries(d.fields.map((f: string) => [f, table.fields[f]])) }, body.values, true)
    for (const [key, when] of Object.entries<any>(d.needs ?? {})) { // what it is for must be open to the public now
      const to = (await ctx.tables.query(table.fields[key].table, { filter: { id: String(values[key] ?? ''), ...when }, limit: 1 }))[0]
      if (!to) throw new Refuse(409, 'This is closed.')
      if (d.check) Object.assign(values, d.check(values, to))
    }
    const f = d.file && body.data ? fileFrom(body.data) : null, link = d.link ? newLink() : ''
    if (d.file === 'required' && !f) throw new Refuse(400, 'Please add the file.')
    await slow(ctx, name, d.perPerson ?? 10, d.perHour ?? 200) // after the checks, so a mistake in the form isn't counted
    const record: any = { ...values, ...(d.also ?? {}), ...(table.start ? { status: table.start } : {}), added: today(), ...(link ? { link_hash: await sha(link) } : {}) }
    if (table.work) Object.assign(record, table.work(record))
    if (table.number) record.number = await nextNumber(ctx, d.table, table.number)
    let row: any
    if (d.turn) row = await takeTurn(ctx, d, record); else row = await ctx.tables.insert(d.table, record)
    if (f) { const key = `${d.table}/${row.id}/${crypto.randomUUID()}.${f.ext}`; await ctx.storage.bucket(APP.bucket).put(key, f.bytes, { contentType: f.type }); await ctx.tables.update(d.table, { id: row.id }, { [table.file]: key }) }
    await note(ctx, d.table, row.id, 'Sent in by the public', { name: 'Someone outside' })
    return { sent: true, ...(link ? { link } : {}), ...(row.number ? { number: row.number } : {}) }
  }
  // Everything below needs a private link, which opens one record and nothing else.
  const d = pickDoor('link'); if (!d || !/^[0-9a-f]{64}$/.test(String(body.link ?? ''))) throw none()
  const row = (await ctx.tables.query(d.table, { filter: { link_hash: await sha(body.link), ...(d.when ?? {}) }, limit: 1 }))[0]
  if (!row) throw none()
  const table = (APP.tables as any)[d.table]
  let over: any = null // what it belongs to, such as the document someone signs. If that is closed, so is the link
  if (d.parent) { over = (await ctx.tables.query(table.fields[d.parent.key].table, { filter: { id: row[d.parent.key], status: d.parent.when }, limit: 1 }))[0]; if (!over) throw none() }
  if (body.action === 'open.view') {
    const thread = d.thread ? await ctx.tables.query(d.thread.table, { filter: { [d.thread.key]: row.id, ...(d.thread.when ?? {}) }, order: { column: 'created_at', ascending: true }, limit: 500 }) : []
    return { row: only(row, d.fields), thread: thread.map((t: any) => only(t, d.thread.fields)), ...(over ? { over: only(over, d.parent.fields) } : {}) }
  }
  if (body.action === 'open.file' && d.file) {
    const key = over ? over[(APP.tables as any)[table.fields[d.parent.key].table].file] : row[table.file], found = key ? await ctx.storage.bucket(APP.bucket).get(key) : null; if (!found) throw none()
    const f = fileFrom(base64(new Uint8Array(await found.arrayBuffer()))); return { type: f.type, data: base64(f.bytes) }
  }
  if (body.action === 'open.reply' && d.thread?.reply) {
    if (d.thread.from && !d.thread.from.includes(row.status)) throw new Refuse(409, 'This is closed.')
    const t = (APP.tables as any)[d.thread.table], values = clean({ fields: Object.fromEntries(d.thread.reply.map((f: string) => [f, t.fields[f]])) }, body.values, true)
    await slow(ctx, `${name} reply`, d.thread.perPerson ?? 60, d.thread.perHour ?? 480)
    const sent = await ctx.tables.insert(d.thread.table, { ...values, ...(d.thread.also ?? {}), [d.thread.key]: row.id, added: today() })
    if (d.thread.then) await ctx.tables.update(d.table, { id: row.id, status: row.status }, { ...d.thread.then, ...(d.thread.stamp ? { [d.thread.stamp]: today() } : {}) })
    return { row: only(sent, d.thread.fields) }
  }
  if (body.action === 'open.move') { // such as cancelling a booking, or signing
    const step = Object.hasOwn(d.moves ?? {}, body.move) ? d.moves[body.move] : null; if (!step) throw none()
    if (!step.from.includes(row.status)) throw new Refuse(409, 'This has already been done, or is closed.')
    const given = step.fields ? clean({ fields: step.fields }, body.values, true) : {}
    await slow(ctx, `${name} ${body.move}`, 20, 200)
    const extra = step.before ? await step.before(ctx, row, given, over) : {}
    const saved = one(await ctx.tables.update(d.table, { id: row.id, status: row.status }, { ...given, ...extra, status: step.to, ...(step.stampAt ? { [step.stampAt]: today() } : {}) }))
    await note(ctx, d.table, row.id, step.label, { name: 'The person with the link' })
    return { row: only(saved.row, d.fields) }
  }
  throw none()
}

/** Checks answers against the questions they belong to, and keeps only those. */
function checkAnswers(values: any, to: any) {
  let given: any; try { given = JSON.parse(values.answers) } catch { throw new Refuse(400, 'Those answers could not be read.') }
  const questions = JSON.parse(to.questions); if (!Array.isArray(given) || given.length !== questions.length) throw new Refuse(400, 'Please reload the page and try again.')
  let score: number | null = null
  const answers = questions.map((q: any, i: number) => {
    const list = q.options ? q.options.split('\n') : [], rule: any = { label: `"${q.ask}"`, required: q.required, max: q.kind === 'Long answer' ? 5000 : 500 }
    if (q.kind === 'Choose any') { const many = Array.isArray(given[i]) ? [...new Set(given[i])] : []; if (many.some((m) => !list.includes(m))) throw new Refuse(400, `${rule.label} isn't one of the choices.`); if (q.required && !many.length) throw new Refuse(400, `${rule.label} needs an answer.`); return many.join('\n') || null }
    if (q.kind === 'Choose one') rule.options = list
    if (q.kind === 'Yes or no') rule.options = ['Yes', 'No']
    if (q.kind === 'Number') rule.type = 'number'
    if (q.kind === 'Date') rule.type = 'date'
    if (q.kind === 'Out of 5') Object.assign(rule, { type: 'number', min: 1, max: 5 })
    if (q.kind === '0 to 10') Object.assign(rule, { type: 'number', min: 0, max: 10 })
    const v: any = clean({ fields: { a: rule } }, { a: given[i] }, true).a
    if (q.kind === 'Email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Refuse(400, `${rule.label} must be an email address.`)
    if (q.kind === '0 to 10' && score === null && v !== null) score = v
    return v
  })
  return { answers: JSON.stringify(answers), ...((APP as any).scored ? { score } : {}) }
}

/** For things only one person can have, such as a time. Each try takes a turn, and only one caller can take it. */
async function takeTurn(ctx: any, d: any, record: any) {
  for (let i = 0; i < 20; i++) {
    const turn = (await ctx.tables.query(APP.counters, { filter: { name: d.turn }, limit: 2 }))
    if (turn.length !== 1 || !Number.isInteger(turn[0].next)) throw new Refuse(500, `The counters table needs one row named ${d.turn}, with a whole number in next.`)
    await d.free(ctx, record) // refuses if someone has it
    const row = await ctx.tables.insert(d.table, record)
    const won = await ctx.tables.update(APP.counters, { id: turn[0].id, next: turn[0].next }, { next: turn[0].next + 1 }).catch(() => [])
    if (won?.length) return row
    await ctx.tables.delete(d.table, { id: row.id }) // someone else went first: look again
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 150))
  }
  throw new Refuse(409, 'Many people are booking at once. Please try again.')
}
