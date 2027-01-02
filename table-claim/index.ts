// Test only: runs a list of table calls at once, each after its own short wait, and says when each began and ended.
export default async function handler(request: any, ctx: any) {
  const { calls } = await request.json()
  const t0 = Date.now()
  const out = await Promise.all(calls.map(async (c: any) => {
    if (c.wait) await new Promise((r) => setTimeout(r, c.wait))
    const start = Date.now() - t0
    try {
      const r = await ctx.tables[c.op](c.table, ...c.args)
      const end = Date.now() - t0
      if (!c.brief) return { start, end, r }
      // names and counts only: a run's answer is kept to 5,000 characters
      const rows = Array.isArray(r) ? r : r.rows
      const names = rows.map((x: any) => x.name)
      return { start, end, n: rows.length, deleted: r.deleted, names: c.only ? names.filter((x: string) => c.only.includes(x)) : names.slice(0, 60) }
    } catch (e: any) { return { start, end: Date.now() - t0, error: String(e?.message ?? e).slice(0, 300) } }
  }))
  return Response.json(out)
}
