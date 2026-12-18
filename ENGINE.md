# Balance engine

The browser, tests and solver use the rules in `src/engine/index.ts`. The state and moves are JSON data. To replay a game, record the seed, starting flags and completed actions in order. A midgame save also needs the current neglect bag, its read position and the generator state, all included in `State`.

## Running a turn

1. Create a position with `initial(seed, flags)`. The standard game defaults every flag to off.
2. `directions(state, origin)` gives the choices from a bowl. Clockwise is 1, counterclockwise is −1. Empty bowls have no directions.
3. `preview(state, origin, dir, order?)` returns the position immediately after the drops and bonus, the landing bowl, playback events and complete legal choices. Use its action with the **original** state. With no pegs anywhere, `legalActions(state)` returns the forced skip.
4. `simulateAction(state, action)` returns the new position and ordered events with independent snapshots. The event's `tilt` holds the old value until settle. Solvers may supply a third argument of `false` to omit snapshots and events.
5. `score(state)` counts stored sets and deducts strain. The level bonus applies only when `isTerminal(state)` is true. A finished state keeps the round and sowing counters at 12 and 3.

Kinds are 1, 2 and 3. Store and bowl counts use indices 0, 1 and 2. All other board indices begin at 0. The pivot, torque, bowl and hole coordinates use positive y upward.

## Calibration and verification

Run these commands from the project root with Node 22.18 or later.

| Command | Result |
| --- | --- |
| `npm test` | Tests geometry, turn order, flags, JSON replay and a winning path for every offered seed |
| `npm run check` | Checks the TypeScript project |
| `npm run balance` | Measures the one-move bot on seeds 1 through 240 |
| `npm run balance -- --count=240 --write` | Recalibrates and rewrites the table in `src/engine/boards.ts` after verifying 40 wins on separate seeds |
| `node scripts/solve.ts 241 11` | Prints a replayable JSON solution for seed 241 with a target of 11 |

The calibration bot evaluates every complete move, including automatic round-end events. It avoids an immediate spill when possible. It values sets, spare pegs, a level plate and remaining pivot shifts. The target selector chooses scores nearest to 80%, 40% and 10% wins, with Standard required to land between 30% and 50%.

| Target | Points | Wins on 240 training seeds |
| --- | ---: | ---: |
| Lesson | 7 | 82.5% |
| Standard | 11 | 42.5% |
| Distinction | 14 | 10.8% |

The median score was 10. Four-peg sowings comprised 3.4% of the bot's moves. These measurements describe this bot's play. Human difficulty still needs playtesting.

The solver first tries the calibration bot, then searches beams of width 8 and 32 as needed. It confirms every solution by replaying all 36 actions against the legal moves. Failure to find a path within that budget leaves the board unverified. All 40 base boards, seeds 241 through 280, passed. The test suite reruns verification for every board.

## Rule choices and experiments

- The supply is unlimited. Strain never ends the game early. The bonus peg goes to the lightest kind among equally scarce kinds.
- Bowls within the level band of the extreme height count as tied. The lowest tie goes to the heaviest bowl, then the lowest index.
- `PEG_ORDER` accepts a complete permutation of the bowl as an ordered list of kinds. Omitting it uses heavy-first order. Use `preview` for a chosen order during play because enumerating every legal permutation of a large bowl can be expensive.
- `LOW_BOWL_HARVEST` uses the low marker shown before lifting. The player chooses two different kinds when available, or one if only one is present. The player can still decline.
- `OTHER_SOWER` distributes the highest bowl after the spill check. It skips an empty highest bowl, breaks ties by lower index, uses heavy-first order and earns no bonus or action. It settles without a second spill.
- `PREVIEW` allows off, partial and full presentation with identical rules.
- `CASTILLO` and `LOANS` are reserved and disabled. The design leaves the sealed weight's amount, location and loading rule unspecified. A loan needs a borrowing trigger, amount and benefit. Enabling either requires those decisions first.

The calibration and verification above use the base game. Changes to experiments can affect attainable scores.
