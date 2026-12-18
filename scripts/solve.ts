import { boards, targets } from '../src/engine/boards.ts'
import { solve } from './solver.ts'

const seed = Number(process.argv[2] ?? boards[0])
const target = Number(process.argv[3] ?? targets[1])
const win = solve(seed, target)
if (win) {
  console.log(JSON.stringify({ seed, target, score: win.rank, moves: win.moves }, null, 2))
} else {
  console.error('No solution found within the search budget.')
  process.exitCode = 1
}
