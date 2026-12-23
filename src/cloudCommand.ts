import { approvals, executeApproval, type ApprovalCommand } from './approval'
import { createSimulation, simulate } from './simulation'
import type { Role } from './collectionPolicy'
import { shift } from './engine'
import type { State } from './types'
export type Command =
  | { kind: 'read' | 'start' }
  | { kind: 'advance'; days: number }
  | { kind: 'decide'; id: string; fingerprint: string; command: ApprovalCommand }
export function dispatch(state: State | undefined, role: Role, input: Command) {
  if (!state && input.kind === 'start') return simulate(createSimulation('small', 'company'))
  if (!state || state.simulation?.scenario !== 'company') throw Error('no run')
  if (input.kind === 'read') return state
  if (input.kind === 'advance' && [1, 7].includes(input.days))
    return simulate(state, shift(state.today, input.days))
  if (input.kind === 'decide') {
    const request = approvals(state).find((r) => r.id === input.id && r.fingerprint === input.fingerprint)
    const cmd = input.command
    if (
      !request ||
      !['approve', 'reject', 'request', 'reassign'].includes(cmd.action) ||
      typeof cmd.note !== 'string' ||
      cmd.note.length > 500 ||
      ('proposal' in cmd && (typeof cmd.proposal !== 'string' || cmd.proposal.length > 1024))
    )
      throw Error('invalid decision')
    return simulate(executeApproval(state, request, role, cmd))
  }
  throw Error('unsupported command')
}
