import { defineAgent } from '@waymakeros/agent-runtime'
export default defineAgent({ async onRequest() { return Response.json({ agent: 'is running' }) } })
