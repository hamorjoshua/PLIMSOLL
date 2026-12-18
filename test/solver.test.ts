import test from 'node:test'
import assert from 'node:assert/strict'
import { solve } from '../scripts/solver.ts'
import { boards, targets } from '../src/engine/boards.ts'
import { score, isTerminal } from '../src/engine/index.ts'

test('every offered seed has a complete, replayable Standard win', () => {
  assert.ok(boards.length > 0)
  assert.equal(new Set(boards).size, boards.length)
  assert.ok(targets[0]! < targets[1]! && targets[1]! < targets[2]!)
  for (const seed of boards) {
    const win = solve(seed, targets[1]!)
    assert.ok(win, 'unsolved seed ' + seed)
    assert.ok(isTerminal(win.state))
    assert.ok(score(win.state) >= targets[1]!)
    assert.equal(win.moves.length, 36)
  }
})
