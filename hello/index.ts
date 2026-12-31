import { greet } from '../shared/greet'

// Runs one sample action and says what happened. A refusal is reported, not thrown.
export default async function handler(request: Request, ctx: any) {
  const input: any = await request.json().catch(() => ({}))
  const key = request.headers.get('X-API-Key')
  try {
    let result: unknown = greet(input.name ?? 'world')
    if (input.do === 'insert') result = await ctx.tables.insert(input.table, input.record)
    if (input.do === 'query') result = await ctx.tables.query(input.table, { limit: 5 })
    if (input.do === 'ai') result = await ctx.ai.generate({ prompt: input.prompt, maxTokens: 50 })
    if (input.do === 'edge-generate') result = await ctx.ai.edge.generate(input.options)
    if (input.do === 'edge-structured') result = await ctx.ai.edge.structured(input.options)
    if (input.do === 'edge-vision') {
      const image = Uint8Array.from(atob(input.image), (c) => c.charCodeAt(0))
      result = await ctx.ai.edge.vision({ ...input.options, images: [image] })
    }
    if (input.do === 'has-ai-binding') result = { envAI: typeof ctx.env?.AI, globalAI: typeof (globalThis as any).AI }
    if (input.do === 'postgres') {
      await ctx.postgres.query('create table if not exists sample_notes (id serial primary key, note text not null)')
      const [written] = await ctx.postgres.sql`insert into sample_notes (note) values (${input.note}) returning id, note`
      const [read] = await ctx.postgres.query('select id, note from sample_notes where id = $1', [written.id])
      result = { written, read }
    }
    if (input.do === 'names') result = ['SAMPLE_VARIABLE', 'SAMPLE_KEPT', 'WAYMAKER_DATABASE_URL'].filter((n) => ctx.env?.[n] ?? (globalThis as any).process?.env?.[n])
    if (input.do === 'throw') throw new Error('sample failure')
    return Response.json({ ok: true, result, trigger: ctx.request?.id ? 'has-id' : 'no-id', sawKey: key !== null })
  } catch (error: any) {
    if (input.do === 'throw') throw error
    return Response.json({ ok: false, error: String(error?.message ?? error) })
  }
}
