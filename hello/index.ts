import { greet } from '../shared/greet'

// Which credentials arrived, as yes/no only: never a value.
const seen = (request: Request) => {
  const x = request.headers.get('X-API-Key'), auth = request.headers.get('Authorization')
  return { x: x !== null, auth: auth !== null, ownX: x === 'agent-test-own', ownAuth: auth === 'Bearer agent-test-own' }
}

// Runs one sample action and says what happened. A refusal is reported, not thrown.
export default async function handler(request: Request, ctx: any) {
  const input: any = await request.json().catch(() => ({}))
  const key = request.headers.get('X-API-Key')
  try {
    let result: unknown = greet(input.name ?? 'world')
    if (input.do === 'insert') result = await ctx.tables.insert(input.table, input.record)
    if (input.do === 'query') result = await ctx.tables.query(input.table, { limit: 5 })
    if (input.do === 'ai') result = await ctx.ai.generate({ prompt: input.prompt, maxTokens: 50 })
    if (input.do === 'throw') throw new Error('sample failure')
    return Response.json({ ok: true, result, trigger: ctx.request?.id ? 'has-id' : 'no-id', sawKey: key !== null, headers: seen(request) })
  } catch (error: any) {
    if (input.do === 'throw') throw error
    return Response.json({ ok: false, error: String(error?.message ?? error) })
  }
}
