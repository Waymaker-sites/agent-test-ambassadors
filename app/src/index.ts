import { query } from '@waymakeros/db'

// Says which of its variables are set (never their values), and whether the database answers.
export default {
  async fetch(_request: Request, env: Record<string, unknown>): Promise<Response> {
    const set = ['SAMPLE_VARIABLE', 'SAMPLE_KEPT', 'DATABASE_URL', 'WAYMAKER_DATABASE_URL'].filter((name) => name in env)
    let database = 'answers'
    try {
      await query('select 1 as one')
    } catch {
      database = 'no answer'
    }
    return Response.json({ set, database })
  },
}
// blocked check
