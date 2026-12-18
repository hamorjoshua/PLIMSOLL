import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, legalActions, lowest, preview, simulateAction } from '../src/engine/index.ts'
import type { Flags, Counts } from '../src/engine/index.ts'

function bare(flags: Partial<Flags>) {
  const s = initial(34, flags)
  s.bowls = s.bowls.map((): Counts => [0, 0, 0])
  return s
}

test('peg order exposes unique permutations, validates the multiset and preserves drop order', () => {
  const s = bare({ PEG_ORDER: true })
  s.bowls[0] = [2, 0, 1]
  const moves = legalActions(s)
  // Three orders in each direction even though there are two identical pieces.
  assert.equal(moves.filter((a) => a.type === 'decline').length, 6)
  assert.equal(new Set(moves.map((a) => JSON.stringify(a))).size, moves.length)
  assert.throws(() => preview(s, 0, 1, [1, 3]))
  assert.throws(() => preview(s, 0, 1, [1, 3, 3]))
  const p = preview(s, 0, 1, [1, 3, 1])
  const events = simulateAction(s, p.actions[0]!).events
  assert.deepEqual(
    events.filter((e) => e.type === 'drop').map((e) => e.kind),
    [1, 3, 1],
  )
  s.flags.PEG_ORDER = false
  assert.throws(() => preview(s, 0, 1, [1, 3, 1]))
})

test('low bowl harvest offers exactly one choice per pair before settle', () => {
  const s = bare({ LOW_BOWL_HARVEST: true })
  s.bowls[3] = [1, 0, 0]
  s.bowls[4] = [1, 1, 1]
  assert.equal(lowest(s), 4)
  const p = preview(s, 3, 1)
  const available = p.actions.filter((a) => a.type === 'harvest')
  assert.deepEqual(
    available.map((a) => [a.kind, a.second]),
    [
      [1, 2],
      [1, 3],
      [2, 3],
    ],
  )
  const { state } = simulateAction(s, available[1]!)
  assert.deepEqual(state.store, [3, 0, 1]) // includes one bonus
  assert.deepEqual(state.bowls[4], [0, 1, 0])
  assert.throws(() => simulateAction(s, { type: 'harvest', kind: 2, origin: 3, dir: 1 }))
  s.bowls[4] = [5, 0, 0]
  assert.deepEqual(
    preview(s, 3, 1).actions.map((a) => a.type),
    ['decline', 'harvest'],
  )
})

test('other sower runs after the spill check, with no action or bonus', () => {
  const s = bare({ OTHER_SOWER: true })
  s.bowls[0] = [1, 0, 0]
  s.bowls[1] = [0, 1, 1]
  s.bowls[7] = [0, 1, 1]
  s.bowls[4] = [16, 0, 0]
  s.bowls[3] = [1, 0, 0]
  s.touched.fill(true)
  s.sowing = 3
  const result = simulateAction(s, { type: 'decline', origin: 3, dir: 1 })
  assert.equal(result.state.strain, 0)
  assert.equal(result.events.find((e) => e.type === 'other')!.bowl, 0)
  assert.deepEqual(result.state.bowls[1], [1, 1, 1])
  assert.deepEqual(result.state.store, [0, 0, 0])
  assert.deepEqual(
    result.events.slice(-5).map((e) => e.type),
    ['other', 'sow', 'drop', 'settle', 'advance'],
  )
  s.bowls[4] = [18, 0, 0]
  const spilled = simulateAction(s, { type: 'decline', origin: 3, dir: 1 })
  assert.equal(spilled.state.strain, 1)
  assert.equal(spilled.events.find((e) => e.type === 'spill')!.bowl, 4)
  // The formerly lowest bowl is now highest and empty.
  assert.ok(!spilled.events.some((e) => e.type === 'other'))
})

test('preview levels affect presentation only', () => {
  for (const PREVIEW of ['off', 'partial', 'full'] as const) {
    const s = initial(20, { PREVIEW })
    const next = simulateAction(s, legalActions(s)[0]!).state
    next.flags.PREVIEW = 'off'
    assert.deepEqual(next, simulateAction(initial(20), legalActions(initial(20))[0]!).state)
  }
})
