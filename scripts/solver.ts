// Width one is the calibration bot. Wider beams are used for finding
// solutions, without treating a failed search as proof of impossibility.
import { isDeepStrictEqual } from 'node:util'
import {
  initial,
  isTerminal,
  legalActions,
  RULES,
  score,
  simulateAction,
  torque,
} from '../src/engine/index.ts'
import type { Action, State } from '../src/engine/index.ts'

type Node = { state: State; rank: number; moves: Action[]; fours: number }

function evaluate(s: State): number {
  if (isTerminal(s)) return score(s)
  const lean = torque(s).magnitude / RULES.SPILL_T
  const loose = s.store[0] + s.store[1] + s.store[2] - 3 * Math.min(...s.store)
  // Keep sets, prefer small imbalances and save the pivot shifts for later.
  return score(s) + 0.19 * loose - 0.14 * s.shifts - 0.4 * lean - 0.8 * Math.max(0, lean - 0.6)
}

function extend(node: Node, width: number): Node[] {
  const out: Node[] = []
  const { state } = node
  const moves = legalActions(state)
  let canAvoidSpill = false
  for (const move of moves) {
    const next = simulateAction(state, move, false).state
    if (width === 1) {
      // At round end look past both neglect and the landing action. Prefer
      // safe moves even when a spill buys an immediate store gain.
      if (next.strain === state.strain && !canAvoidSpill) {
        out.length = 0
        canAvoidSpill = true
      } else if (next.strain > state.strain && canAvoidSpill) continue
    }
    const rank = evaluate(next)
    if (out.length >= width && rank <= out[width - 1]!.rank) continue
    const count = move.type === 'skip' ? 0 : state.bowls[move.origin]!.reduce((a, b) => a + b, 0)
    const n = {
      state: next,
      rank,
      moves: [...node.moves, move],
      fours: node.fours + Number(count === 4),
    }
    const i = out.findIndex((c) => c.rank < rank)
    out.splice(i === -1 ? out.length : i, 0, n)
    if (out.length > width) out.pop()
  }
  return out
}

export function search(seed: number, width = 1): Node {
  if (!Number.isInteger(width) || width < 1) throw new RangeError('Expected a positive beam width')
  let beam: Node[] = [{ state: initial(seed), rank: 0, moves: [], fours: 0 }]
  while (!isTerminal(beam[0]!.state)) {
    const next = beam.flatMap((node) => extend(node, width))
    beam = next.sort((a, b) => b.rank - a.rank).slice(0, width)
  }
  return beam[0]!
}

export function verify(seed: number, moves: Action[], target: number): State {
  let state = initial(seed)
  for (const move of moves) {
    const found = legalActions(state).some((a) => isDeepStrictEqual(a, move))
    if (!found) throw new Error('Invalid solution')
    state = simulateAction(state, move).state
  }
  if (!isTerminal(state) || score(state) < target) throw new Error('Target not reached')
  return state
}

export function solve(seed: number, target: number): Node | undefined {
  for (const width of [1, 8, 32]) {
    const node = search(seed, width)
    if (node.rank >= target) {
      verify(seed, node.moves, target)
      return node
    }
  }
}
