export const dynamic = 'force-dynamic'
// Which sample variables are set, and whether any platform name is visible. Names only, never values.
export async function GET(request) {
  const names = Object.keys(process.env)
  return Response.json({ served: new URL(request.url).searchParams.get('q'), sample: 'SAMPLE_VARIABLE' in process.env, platform: names.filter((n) => /TOKEN|SECRET|CF_|CLOUDFLARE/.test(n)) })
}
