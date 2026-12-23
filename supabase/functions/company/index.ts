import { dispatch } from '../../../src/cloudCommand'
const host = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'apikey,authorization,content-type',
  'cache-control': 'no-store',
}
const respond = (body: unknown, status = 200) => Response.json(body, { status, headers })
async function db(path: string, body?: unknown) {
  const response = await fetch(host + '/rest/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw Error('storage')
  return response.json()
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  const token = req.headers.get('authorization')
  if (req.method !== 'POST' || !token?.startsWith('Bearer ') || token.length > 8192) return respond({}, 401)
  try {
    const auth = await fetch(host + '/auth/v1/user', { headers: { apikey: key, Authorization: token } })
    if (!auth.ok) return respond({}, 401)
    const user = await auth.json()
    if (!user.id || user.is_anonymous || !user.email_confirmed_at) return respond({}, 403)
    const actor = user.id
    const where = '?user_id=eq.' + encodeURIComponent(actor)
    const [member] = await db('lab_members' + where + '&select=authority')
    if (!member) return respond({}, 403)
    const text = await req.text()
    if (text.length > 16384) return respond({}, 413)
    const { command, revision } = JSON.parse(text)
    const [row] = await db('lab_runs' + where + '&select=revision,snapshot')
    const role = member.authority
    if (command.kind === 'read' && !row) return respond({ revision: 0, role })
    if (command.kind !== 'read' && revision !== (row?.revision ?? 0)) return respond({}, 409)
    const state = row?.snapshot
    for (const d of Object.values<any>(state?.workflow?.documents ?? {}))
      if (d.file) d.file.blob = new Blob([d.file.blob], { type: 'text/plain' })
    const result = dispatch(state, role, command)
    for (const d of Object.values<any>(result.workflow?.documents ?? {}))
      if (d.file) d.file.blob = await d.file.blob.text()
    const next =
      command.kind === 'read'
        ? row.revision
        : await db('rpc/lab_commit', {
            actor,
            expected: revision,
            required_role: role,
            payload: result,
            entry: {
              kind: command.kind,
              date: result.today,
              role,
              decision: command.kind === 'decide' ? result.approvalHistory?.at(-1) : null,
            },
          })
    return respond({ state: result, revision: next, role })
  } catch {
    return respond({}, 409)
  }
})
