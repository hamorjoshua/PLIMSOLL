import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RULES,
  bowlPoint,
  holePoint,
  torque,
  height,
  initial,
  lowest,
  directions,
} from '../src/engine/index.ts'
import type { Counts } from '../src/engine/index.ts'

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) <= RULES.EPSILON, `${actual} ≠ ${expected}`)

test('bowl and hole coordinates are clockwise from vertical', () => {
  near(bowlPoint(0).x, 0)
  near(bowlPoint(0).y, 1)
  near(bowlPoint(1).x, Math.SQRT1_2)
  near(bowlPoint(1).y, Math.SQRT1_2)
  near(holePoint(3).x, -0.4)
  near(holePoint(3).y, 0)
  near(holePoint(7).x, 0.75 * Math.SQRT1_2)
  near(holePoint(7).y, -0.75 * Math.SQRT1_2)
})

test('raw torque includes every piece, shifted pivot and both lever arms', () => {
  const s = initial(17)
  s.bowls = s.bowls.map((): Counts => [0, 0, 0])
  s.bowls[0] = [0, 1, 1] // 5 north
  s.bowls[6] = [3, 0, 0] // 3 west
  s.holes[1] = 2 // 0.8 east
  s.holes[8] = 3 // 2.25 south
  s.store = [1, 8, 9] // off the plate
  s.pivot = { x: -0.1, y: 0.2 } // add (1.3, -2.6)
  const t = torque(s)
  near(t.x, -0.9)
  near(t.y, 0.15)
  near(t.magnitude, Math.hypot(0.9, 0.15))
  near(height(s, 6), -(0.9 * 0.9 - 0.2 * 0.15))
  assert.equal(lowest(s), 6)
})

test('level band includes its boundary and downhill is local, read before lifting', () => {
  const s = initial(1)
  s.bowls.fill([1, 0, 0])
  s.pivot = { x: -1 / (16 * Math.SQRT2), y: 0 }
  assert.deepEqual(directions(s, 0).sort(), [-1, 1])
  s.pivot.x *= 1.1
  assert.deepEqual(directions(s, 0), [1])
  assert.deepEqual(directions(s, 4), [-1])
  assert.deepEqual(directions(s, 2).sort(), [-1, 1])
  s.bowls[0] = [0, 0, 0]
  assert.deepEqual(directions(s, 0), [])
})

test('lowest tie is decided by weight then bowl index', () => {
  const s = initial(1)
  s.bowls.fill([0, 0, 0])
  s.bowls[0] = [4, 0, 0]
  s.bowls[1] = [4, 0, 0]
  assert.equal(lowest(s), 0)
  s.bowls[1] = [0, 1, 1]
  s.bowls[5] = [1, 0, 0]
  assert.equal(lowest(s), 1)
})
