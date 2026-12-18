import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RULES,
  initial,
  isTerminal,
  legalActions,
  preview,
  incoming,
  score,
  simulateAction,
  torque,
} from '../src/engine/index.ts'
import type { Counts } from '../src/engine/index.ts'

function bare() {
  const s = initial(314)
  s.bowls = s.bowls.map((): Counts => [0, 0, 0])
  return s
}

test('initial setup follows the deal constraints and uses a uint32 seed', () => {
  for (let seed = 0; seed < 100; seed++) {
    const s = initial(seed)
    assert.deepEqual(s, initial(seed + 2 ** 32))
    assert.ok(torque(s).magnitude <= RULES.START_MAX_T + RULES.EPSILON)
    for (const c of s.bowls) {
      assert.equal(c[0] + c[1] + c[2], 3)
      assert.ok(!c.includes(3))
    }
    for (const i of [0, 1, 2])
      assert.equal(
        s.bowls.reduce((n, c) => n + c[i]!, 0),
        8,
      )
    assert.ok(s.holes.every((h) => h === null))
    assert.equal(s.bag.length, 0)
  }
})

test('sowing drops heaviest first and skips the source on every lap', () => {
  const s = bare()
  s.bowls[7] = [2, 8, 6]
  const before = structuredClone(s)
  const p = preview(s, 7, -1)
  assert.deepEqual(s, before)
  assert.deepEqual(
    p.events.filter((e) => e.type === 'drop').map((e) => e.bowl),
    [6, 5, 4, 3, 2, 1, 0, 6, 5, 4, 3, 2, 1, 0, 6, 5],
  )
  assert.deepEqual(
    p.events.filter((e) => e.type === 'drop').map((e) => e.kind),
    [3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1],
  )
  assert.deepEqual(p.state.bowls[7], [0, 0, 0])
  assert.deepEqual(p.state.touched, [false, false, false, false, false, true, false, true])
  assert.equal(p.landing, 5)
  assert.ok(p.events.every((e) => e.tilt.magnitude === torque(s).magnitude))
  assert.deepEqual(p.state.store, [1, 0, 0])
})

test('bonus is resolved before action and may be set immediately', () => {
  const s = bare()
  s.store = [1, 0, 2]
  s.bowls[0] = [0, 1, 0]
  s.bowls[1] = [1, 0, 1]
  const p = preview(s, 0, 1)
  assert.deepEqual(p.state.store, [1, 1, 2])
  assert.equal(p.actions.length, 1 + 3 * 12)
  assert.deepEqual(
    p.actions,
    legalActions(s).filter((a) => a.type !== 'skip' && a.origin === 0 && a.dir === 1),
  )
  const { state, events } = simulateAction(s, { type: 'set', origin: 0, dir: 1, kind: 2, hole: 10 })
  assert.deepEqual(
    events.map((e) => e.type),
    ['sow', 'drop', 'mark', 'bonus', 'set', 'settle', 'advance'],
  )
  assert.deepEqual(state.store, [1, 0, 2])
  assert.equal(state.holes[10], 2)
  assert.deepEqual(events.find((e) => e.type === 'settle')?.tilt, torque(state))
  assert.deepEqual(events.at(-1)?.state, state)
  assert.deepEqual(events.slice(0, p.events.length), p.events)
})

test('harvest moves every selected peg and allows decline', () => {
  const s = bare()
  s.bowls[3] = [1, 0, 0]
  s.bowls[4] = [3, 0, 1]
  const p = preview(s, 3, 1)
  assert.equal(p.actions.length, 3)
  const { state } = simulateAction(s, { type: 'harvest', origin: 3, dir: 1, kind: 1 })
  assert.deepEqual(state.store, [4, 0, 0])
  assert.deepEqual(state.bowls[4], [0, 0, 1])
  assert.deepEqual(
    simulateAction(s, { type: 'decline', origin: 3, dir: 1 }).state.bowls[4],
    [4, 0, 1],
  )
})

test('lift allows relocation and return to store, never stacking', () => {
  const s = bare()
  s.bowls[1] = [1, 0, 0]
  s.holes[0] = 3
  s.holes[2] = 3
  const move = { type: 'lift', origin: 1, dir: 1, from: 0 } as const
  assert.equal(preview(s, 1, 1).actions.length, 1 + 2 * 11)
  assert.throws(() => simulateAction(s, { ...move, to: 2 }), RangeError)
  const moved = simulateAction(s, { ...move, to: 1 }).state
  assert.equal(moved.holes[0], null)
  assert.equal(moved.holes[1], 3)
  assert.deepEqual(simulateAction(s, { ...move, to: null }).state.store, [0, 0, 1])
})

test('shift permits exactly three steps including the radius boundary', () => {
  const s = bare()
  s.bowls[2] = [1, 0, 0]
  s.shifts = 2
  s.pivot.x = 0.2
  const move = { type: 'shift', origin: 2, dir: 1, bowl: 2 } as const
  assert.equal(preview(s, 2, 1).actions.length, 9)
  const { state } = simulateAction(s, move)
  assert.ok(Math.abs(state.pivot.x - 0.3) <= RULES.EPSILON)
  assert.equal(state.shifts, 3)
  s.pivot.x = 0.21
  assert.throws(() => simulateAction(s, move), RangeError)
  s.shifts = 3
  assert.equal(preview(s, 2, 1).actions.length, 1)
})

test('neglect ignores only touched bowls, refills bags and may cause one spill', () => {
  const s = bare()
  s.sowing = 3
  s.bowls[4] = [9, 0, 0]
  s.bowls[7] = [1, 0, 0]
  s.touched.fill(true)
  s.touched[4] = s.touched[5] = s.touched[6] = false
  s.bag = [3, 3, 3, 1, 1, 1, 2, 2, 2]
  s.bagIndex = 6
  const result = simulateAction(s, { type: 'decline', origin: 7, dir: -1 })
  const { state, events } = result
  assert.deepEqual(
    events.filter((e) => e.type === 'neglect').map((e) => e.bowl),
    [4, 5],
  )
  assert.ok(
    events.find((e) => e.type === 'settle')!.tilt.magnitude <= RULES.SPILL_T + RULES.EPSILON,
  )
  assert.equal(events.filter((e) => e.type === 'spill').length, 1)
  assert.equal(events.find((e) => e.type === 'spill')!.bowl, 4)
  assert.equal(state.strain, 1)
  assert.equal(state.round, 2)
  assert.equal(state.sowing, 1)
  assert.ok(!state.touched.some(Boolean))
  assert.deepEqual(state.bowls[4], [0, 0, 0])
  assert.deepEqual(state.bowls[5], [0, 1, 0])
  assert.equal(state.bagIndex, 8)
  state.sowing = 3
  const next = simulateAction(state, legalActions(state)[0]!).state
  assert.equal(next.bagIndex, 5)
  assert.deepEqual([...next.bag].sort(), [1, 1, 1, 2, 2, 2, 3, 3, 3])
})

test('exact spill threshold is safe and empty board skips still advance time', () => {
  const s = bare()
  assert.deepEqual(legalActions(s), [{ type: 'skip' }])
  const skipped = simulateAction(s, { type: 'skip' }).state
  assert.equal(skipped.sowing, 2)
  s.sowing = 3
  s.bowls[7] = [1, 0, 0]
  s.bowls[0] = [9, 0, 0]
  s.touched.fill(true)
  const result = simulateAction(s, { type: 'decline', origin: 7, dir: 1 })
  assert.equal(result.state.strain, 0)
  assert.throws(() => simulateAction(s, { type: 'skip' }), RangeError)
  assert.throws(() => preview(s, 7, -1), RangeError)
  assert.throws(() => preview(s, 3, 1), RangeError)
})

test('score counts stored sets and strain, reserving level points for the end', () => {
  const s = bare()
  s.store = [11, 9, 7]
  s.strain = 5
  s.touched.fill(true)
  s.round = 12
  s.sowing = 3
  s.holes[0] = 1
  assert.equal(score(s), -3)
  const { state } = simulateAction(s, { type: 'skip' })
  assert.equal(score(state), 0)
  assert.ok(isTerminal(state))
  assert.deepEqual(legalActions(state), [])
  assert.throws(() => simulateAction(state, { type: 'skip' }))
})

test('state, events and complete legal actions are deterministic across a full JSON replay', () => {
  let state = initial(42)
  for (let turn = 0; turn < 36; turn++) {
    assert.ok(!isTerminal(state))
    const moves = legalActions(state)
    assert.ok(moves.length)
    const copy = JSON.stringify(state)
    for (const move of moves) {
      assert.doesNotThrow(() => simulateAction(state, move, false))
    }
    const move = moves[(turn * 23 + 13) % moves.length]!
    const played = simulateAction(state, move)
    assert.deepEqual(played, simulateAction(JSON.parse(copy), JSON.parse(JSON.stringify(move))))
    assert.deepEqual(played.state, simulateAction(state, move, false).state)
    assert.equal(JSON.stringify(state), copy)
    state = played.state
  }
  assert.ok(isTerminal(state))
})

test('incoming shows exactly the pegs Neglect adds at round end', () => {
  for (const seed of [3, 17, 2024]) {
    let s = initial(seed)
    while (s.sowing < 3) s = simulateAction(s, legalActions(s)[0]!).state
    const before = JSON.stringify(s)
    const shown = incoming(s)
    assert.equal(JSON.stringify(s), before, 'incoming does not change the state')
    s.touched.forEach((t, i) => assert.equal(shown[i] === undefined, t))
    const action = legalActions(s)[0]!
    assert.ok('origin' in action)
    const sown = preview(s, action.origin, action.dir).state
    const expected = incoming(sown)
      .map((kind, bowl) => (kind ? { bowl, kind } : undefined))
      .filter(Boolean)
    const { events } = simulateAction(s, action)
    const added = events.filter((e) => e.type === 'neglect').map((e) => ({ bowl: e.bowl, kind: e.kind }))
    assert.deepEqual(added, expected)
  }
})
