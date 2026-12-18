import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, torque, preview, simulateAction, type Point } from '../src/engine/index.ts'
import { advance, lean } from '../src/ui/tilt.ts'

const zero = { x: 0, y: 0 }
const rest = { angle: zero, speed: zero }
const norm = ({ x, y }: Point) => Math.hypot(x, y)

test('a level hold lies flat and a load dips the corresponding side on screen', () => {
  const s = initial(272)
  s.bowls.fill([1, 0, 0])
  assert.deepEqual(lean(torque(s)), zero)
  s.bowls[1] = [1, 1, 0] // northeast
  const a = lean(torque(s))
  assert.ok(a.x > 0 && Math.abs(a.x + a.y) < 1e-12)
  s.bowls[1] = [1, 1, 1]
  assert.ok(norm(lean(torque(s))) > norm(a))
  s.bowls[1] = [1, 1, 100]
  assert.ok(norm(lean(torque(s))) < Math.PI / 5)
})

test('partial previews show direction without disclosing the size of the load', () => {
  const a = lean({ x: 3, y: -4, magnitude: 5 }, true)
  const b = lean({ x: 9, y: -12, magnitude: 15 }, true)
  assert.ok(a.x > 0 && a.y > 0)
  assert.ok(Math.abs(norm(a) - norm(b)) < 1e-12)
})

test('each landing changes the live lean and shifting the pivot can counter it', () => {
  const s = initial(272)
  const sow = preview(s, 0, 1)
  let before = lean(torque(s))
  for (const event of sow.events) {
    if (event.type !== 'sow' && event.type !== 'drop') continue
    const after = lean(torque(event.state))
    assert.notDeepEqual(after, before)
    before = after
  }
  const result = simulateAction(s, { origin: 0, dir: 1, type: 'shift', bowl: 3 })
  assert.ok(norm(lean(torque(result.state))) < norm(before))
})

test('the plate rocks past equilibrium gently and settles independently of frame rate', () => {
  const target = { x: 0.2, y: -0.1 }
  const peak = advance(rest, target, 0.2)
  assert.ok(norm(peak.angle) > norm(target) && norm(peak.angle) < 1.12 * norm(target))
  let m = rest
  for (let i = 0; i < 12; i++) m = advance(m, target, 1 / 60)
  for (const k of ['x', 'y'] as const) {
    assert.ok(Math.abs(m.angle[k] - peak.angle[k]) < 1e-12)
    assert.ok(Math.abs(m.speed[k] - peak.speed[k]) < 1e-12)
  }
  const settled = advance(m, target, 1)
  assert.ok(Math.hypot(settled.angle.x - target.x, settled.angle.y - target.y) < 0.00001)
  assert.ok(norm(settled.speed) < 0.0001)
})

test('a second landing preserves momentum while the hold is still moving', () => {
  const falling = advance(rest, { x: 0.3, y: 0 }, 0.06)
  const redirected = advance(falling, { x: 0, y: 0.1 }, 0.01)
  assert.ok(redirected.angle.x > falling.angle.x)
  assert.ok(redirected.angle.y > 0)
})
