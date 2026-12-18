import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, RULES, torque, type Point } from '../src/engine/index.ts'
import { impact, landingTime, lean, settle } from '../src/ui/tilt.ts'

const size = (p: Point) => Math.hypot(p.x, p.y)
const east = (x: number) => ({ x, y: 0, magnitude: x })

test('the deck leans downhill in screen coordinates and stays level at rest', () => {
  const t = torque(initial(272))
  const slope = lean(t)
  assert.ok(slope.x > 0 && slope.y > 0)
  assert.ok(Math.abs(slope.x * t.y + slope.y * t.x) < 1e-10)
  assert.deepEqual(lean(east(0)), { x: 0, y: 0 })
  assert.deepEqual(lean(east(1e-14), true), { x: 0, y: 0 })
})

test('ordinary loads are visible and even severe overloads stay below 22 degrees', () => {
  const start = size(lean(torque(initial(272))))
  const spill = size(lean(east(RULES.SPILL_T)))
  assert.ok(start > 8 && start < 11)
  assert.ok(spill > 17 && spill < 20)
  const extreme = size(lean(east(100)))
  assert.ok(extreme > spill && extreme < 22)
})

test('a partial preview gives the direction without revealing the amount of tilt', () => {
  assert.deepEqual(lean(east(1), true), lean(east(16), true))
  assert.ok(lean({ x: 0, y: 2, magnitude: 2 }, true).y < 0)
})

test('cargo briefly dips its landing bay in proportion to its weight', () => {
  const drop = { bowl: 6, weight: 3 }
  const peak = (1 + landingTime) / 2
  const iron = impact(drop, peak)
  assert.ok(iron.x < 0 && Math.abs(iron.y) < 1e-10)
  assert.ok(size(iron) > size(impact({ ...drop, weight: 1 }, peak)))
  assert.ok(size(iron) < 3)
  for (const time of [0, landingTime, 1]) assert.ok(size(impact(drop, time)) < 1e-10)
})

test('settling has a gentle rebound and finishes at the measured angle', () => {
  const samples = Array.from({ length: 101 }, (_, i) => settle(i / 100))
  assert.equal(samples[0], 0)
  assert.equal(samples.at(-1), 1)
  assert.ok(Math.max(...samples) > 1 && Math.max(...samples) < 1.05)
  assert.ok(samples.slice(80).every((f) => Math.abs(1 - f) < 0.005))
})
