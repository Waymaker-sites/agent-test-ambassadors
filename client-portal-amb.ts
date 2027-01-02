const TEAM = { staff: 'all', admin: 'all' }, SEE = { client: 'theirs', ...TEAM }
const SHARE = { share: { label: 'Share with the client', from: ['draft'], to: 'shared', by: TEAM }, hide: { label: 'Hide from the client', from: ['shared'], to: 'draft', by: TEAM } }
const FOR = { label: 'Project', type: 'link', table: 'portal_projects', required: true, once: true, copies: { client: 'client' } } // whose it is comes from the project, never from the page
const APP = {
  people: 'portal_people', history: 'portal_history', bucket: 'portal-files',
  roles: ['client', 'staff', 'admin'], party: 'client', partyRole: 'client', partyTable: 'portal_clients', // a client sees only what belongs to the client named in their row
  tables: {
    portal_clients: {
      one: 'client', title: 'name', party: 'id', hidden: { client: ['notes'] },
      fields: { name: { label: 'Name', required: true, max: 200 }, contact: { label: 'Main person', max: 200 }, email: { label: 'Email', max: 200, kind: 'email' }, phone: { label: 'Phone', max: 40, kind: 'tel' }, notes: { label: 'Notes (the client never sees these)', long: true, max: 5000 } },
      see: SEE, add: ['staff', 'admin'], change: TEAM, remove: { admin: 'all' },
    },
    portal_projects: {
      one: 'project', title: 'name', party: 'client', start: 'active', statuses: { active: 'Under way', waiting: 'Waiting for the client', done: 'Finished' }, hidden: { client: ['asked'] },
      fields: { client: { label: 'Client', type: 'link', table: 'portal_clients', required: true, once: true }, name: { label: 'Project', required: true, max: 200 }, about: { label: 'About it', long: true, max: 5000 }, progress: { label: 'How much is done, in %', type: 'number', min: 0, max: 100, step: 5, start: 0 }, next: { label: 'What happens next', max: 500 }, due: { label: 'Due', type: 'date' } },
      shown: { asked: { label: 'Needs your reply', type: 'yesno' } },
      see: SEE, add: ['staff', 'admin'], change: TEAM, remove: { admin: 'all' }, takes: ['portal_updates', 'portal_messages'],
      moves: { wait: { label: 'Waiting for the client', from: ['active'], to: 'waiting', by: TEAM }, go: { label: 'Under way', from: ['waiting', 'done'], to: 'active', by: TEAM }, finish: { label: 'Finished', from: ['active', 'waiting'], to: 'done', by: TEAM } },
    },
    portal_updates: {
      one: 'update', title: 'title', party: 'client', start: 'draft', statuses: { draft: 'Draft', shared: 'Shared' }, only: { client: { status: 'shared' } },
      fields: { project: FOR, title: { label: 'Title', required: true, max: 200 }, body: { label: 'What to say', required: true, long: true, rows: 8, max: 10000 } },
      see: SEE, add: ['staff', 'admin'], change: TEAM, remove: TEAM, moves: SHARE,
    },
    portal_files: {
      one: 'file', title: 'name', party: 'client', start: 'draft', file: 'file_key', statuses: { draft: 'Draft', shared: 'Shared' }, only: { client: { status: 'shared' } },
      fields: { project: FOR, name: { label: 'Name', required: true, max: 200 } },
      see: SEE, add: ['staff', 'admin'], change: TEAM, remove: TEAM, moves: SHARE,
    },
    portal_messages: {
      one: 'message', title: 'body', party: 'client', of: 'project', owner: 'by_id', ownerName: 'by_name', shown: { by_name: { label: 'Who' } },
      fields: { project: FOR, body: { label: 'Message', required: true, long: true, max: 5000 } },
      see: SEE, add: ['client', 'staff', 'admin'], change: {}, remove: { admin: 'all' },
      then: { key: 'project', set: (me: any) => ({ asked: me.role === 'client' }) },
    },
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

// Nothing in this app is open to people who aren't signed in.
const openDoor = async (_body: any, _ctx: any): Promise<any> => { throw new Refuse(404, 'That was not found.') }
const newLink = () => '', sha = async (s: string) => s
