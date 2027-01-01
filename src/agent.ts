import { defineAgent } from '@waymakeros/agent-runtime'

// Test Agent for the live proof. It answers with what it remembers; it never returns a value from ctx.env.
export default defineAgent({
  async onRequest(request, ctx) {
    const { pathname } = new URL(request.url)
    if (pathname === '/count') {
      const n = ((await ctx.state.get<number>('n')) ?? 0) + 1
      await ctx.state.put('n', n)
      return Response.json({ agent: 'is running', build: 1, tenant: ctx.tenantId, n })
    }
    if (pathname === '/remind') {
      await ctx.state.delete('woke')
      await ctx.schedule.in(20_000)
      return Response.json({ tenant: ctx.tenantId, asked: new Date().toISOString() })
    }
    if (pathname === '/woke') return Response.json({ tenant: ctx.tenantId, woke: (await ctx.state.get('woke')) ?? null })
    if (pathname === '/env') return Response.json({ names: Object.keys(ctx.env ?? {}).sort(), plain: (ctx.env as any)?.COLOUR === 'teal' })
    if (pathname === '/away') return Response.redirect('https://example.com/agent-test-away', 302)
    if (pathname === '/ask') {
      try {
        const r = await ctx.ai.generate({ prompt: 'agent-test: say ok', maxTokens: 16 })
        return Response.json({ answered: true, by: r.provider })
      } catch (e) { return Response.json({ answered: false, error: String((e as Error).message).slice(0, 200) }) }
    }
    if (pathname === '/boom') throw new Error('agent-test failure')
    return Response.json({ agent: 'is running', build: 1, tenant: ctx.tenantId })
  },
  async onAlarm(ctx) {
    await ctx.state.put('woke', { at: new Date().toISOString(), tenant: ctx.tenantId })
  },
})
