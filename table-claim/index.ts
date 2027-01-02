// Test only: runs a list of table calls at once, each after its own short wait, and says when each began and ended.
export default async function handler(request: any, ctx: any) {
  const { calls } = await request.json()
  const t0 = Date.now()
  const out = await Promise.all(calls.map(async (c: any) => {
    if (c.wait) await new Promise((r) => setTimeout(r, c.wait))
    const start = Date.now() - t0
    try {
      const r = await ctx.tables[c.op](c.table, ...c.args)
      return { start, end: Date.now() - t0, r }
    } catch (e: any) { return { start, end: Date.now() - t0, error: String(e?.message ?? e).slice(0, 300) } }
  }))
  return Response.json(out)
}
