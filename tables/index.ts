// Runs the table calls it is given, in order, and reports each answer. A refusal is reported, not thrown.
export default async function handler(request: Request, ctx: any) {
  const input: any = await request.json().catch(() => ({}))
  const out: unknown[] = []
  for (const [name, op, ...args] of input.steps ?? []) {
    if (!['query', 'insert', 'update', 'delete'].includes(op)) continue
    try { out.push([name, 'ok', await ctx.tables[op](input.table, ...args)]) }
    catch (error: any) { out.push([name, 'refused', String(error?.message ?? error)]) }
  }
  return Response.json(out)
}
