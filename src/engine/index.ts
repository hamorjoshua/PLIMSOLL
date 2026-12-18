import { shuffle } from './random.ts'

export const RULES = {
  BOWLS: 8,
  KINDS: [1, 2, 3],
  START_PER_KIND: 8,
  NEGLECT_PER_KIND: 3,
  INNER_HOLES: 4,
  R_OUT: 0.75,
  R_IN: 0.4,
  ROUNDS: 12,
  SOWINGS_PER_ROUND: 3,
  START_MAX_T: 3,
  SPILL_T: 10,
  LEVEL_BAND: 0.5,
  LEVEL_FINAL: 2,
  LEVEL_BONUS: 3,
  STRAIN_COST: 2,
  SET_VALUE: 1,
  SHIFT_STEP: 0.1,
  SHIFT_MAX_R: 0.3,
  SHIFT_USES: 3,
  EPSILON: 1e-12,
  FLAGS: {
    PEG_ORDER: false,
    LOW_BOWL_HARVEST: false,
    OTHER_SOWER: false,
    CASTILLO: false,
    LOANS: false,
    PREVIEW: 'off',
  },
} as const

export type Kind = (typeof RULES.KINDS)[number]
export type Counts = [number, number, number]
export type Direction = 1 | -1
export type Point = { x: number; y: number }
export type Tilt = Point & { magnitude: number }
export type Flags = {
  PEG_ORDER: boolean
  LOW_BOWL_HARVEST: boolean
  OTHER_SOWER: boolean
  PREVIEW: 'off' | 'partial' | 'full'
  // Reserved until the design specifies how weight enters these systems.
  CASTILLO: false
  LOANS: false
}
export type State = {
  seed: number
  rng: number
  flags: Flags
  bowls: Counts[]
  holes: (Kind | null)[]
  pivot: Point
  store: Counts
  strain: number
  shifts: number
  round: number
  sowing: number
  touched: boolean[]
  bag: Kind[]
  bagIndex: number
  finished: boolean
}
type Sow = { origin: number; dir: Direction; order?: Kind[] }
type Effect =
  | { type: 'decline' }
  | { type: 'harvest'; kind: Kind; second?: Kind }
  | { type: 'set'; kind: Kind; hole: number }
  | { type: 'lift'; from: number; to: number | null }
  | { type: 'shift'; bowl: number }
export type Action = (Sow & Effect) | { type: 'skip' }

type Cue = {
  type:
    | Action['type']
    | 'sow'
    | 'drop'
    | 'mark'
    | 'bonus'
    | 'settle'
    | 'neglect'
    | 'spill'
    | 'advance'
    | 'end'
    | 'other'
  bowl?: number
  kind?: Kind
  count?: number
  hole?: number
  from?: number
  dir?: Direction
}
export type Event = Cue & { state: State; tilt: Tilt }
type Emit = (cue: Cue) => void
export type Preview = { state: State; events: Event[]; landing: number; actions: Action[] }

const blank = (): Counts => [0, 0, 0]
const size = (c: Counts) => c[0] + c[1] + c[2]
const mass = (c: Counts) => c[0] + 2 * c[1] + 3 * c[2]
const ring = (i: number) => (i + RULES.BOWLS) % RULES.BOWLS
const radii = Array.from({ length: RULES.BOWLS }, (_, i) => {
  const a = (2 * Math.PI * i) / RULES.BOWLS
  return { x: Math.sin(a), y: Math.cos(a) }
})
function radial(i: number, radius: number): Point {
  const p = radii[i]!
  return { x: p.x * radius, y: p.y * radius }
}
const holes = Array.from({ length: RULES.INNER_HOLES + RULES.BOWLS }, (_, i) =>
  i < RULES.INNER_HOLES ? radial(2 * i, RULES.R_IN) : radial(i - RULES.INNER_HOLES, RULES.R_OUT),
)

export const bowlPoint = (i: number): Point => ({ ...radii[i]! })
export const holePoint = (i: number): Point => ({ ...holes[i]! })

export function torque(s: State): Tilt {
  let x = 0
  let y = 0
  for (let i = 0; i < radii.length; i++) {
    const w = mass(s.bowls[i]!)
    x += w * (radii[i]!.x - s.pivot.x)
    y += w * (radii[i]!.y - s.pivot.y)
  }
  for (let i = 0; i < holes.length; i++) {
    const w = s.holes[i]
    if (!w) continue
    x += w * (holes[i]!.x - s.pivot.x)
    y += w * (holes[i]!.y - s.pivot.y)
  }
  return { x, y, magnitude: Math.hypot(x, y) }
}

export function height(s: State, bowl: number, t: Tilt = torque(s)): number {
  const p = radii[bowl]!
  return -((p.x - s.pivot.x) * t.x + (p.y - s.pivot.y) * t.y)
}

export function lowest(s: State, t: Tilt = torque(s)): number {
  const heights = radii.map((_, i) => height(s, i, t))
  const limit = Math.min(...heights) + RULES.LEVEL_BAND + RULES.EPSILON
  let most = -1
  let winner = 0
  for (const [i, bowl] of s.bowls.entries()) {
    if (heights[i]! <= limit && mass(bowl) > most) {
      winner = i
      most = mass(bowl)
    }
  }
  return winner
}

export function directions(s: State, origin: number, t: Tilt = torque(s)): Direction[] {
  if (!s.bowls[origin] || !size(s.bowls[origin])) return []
  const delta = height(s, ring(origin + 1), t) - height(s, ring(origin - 1), t)
  return Math.abs(delta) <= RULES.LEVEL_BAND + RULES.EPSILON ? [1, -1] : [delta < 0 ? 1 : -1]
}

const bag = (n: number) => RULES.KINDS.flatMap((k) => Array<Kind>(n).fill(k))

export function initial(seed: number, flags: Partial<Flags> = {}): State {
  if (flags.CASTILLO || flags.LOANS) throw new RangeError('Unspecified weight experiment')
  const s: State = {
    seed: seed >>> 0,
    rng: seed >>> 0,
    flags: { ...RULES.FLAGS, ...flags },
    bowls: [],
    holes: holes.map(() => null),
    pivot: { x: 0, y: 0 },
    store: blank(),
    strain: 0,
    shifts: 0,
    round: 1,
    sowing: 1,
    touched: radii.map(() => false),
    bag: [],
    bagIndex: 0,
    finished: false,
  }
  const deal = bag(RULES.START_PER_KIND)
  const perBowl = deal.length / RULES.BOWLS
  do {
    shuffle(s, deal)
    s.bowls = radii.map(blank)
    deal.forEach((k, i) => s.bowls[Math.floor(i / perBowl)]![k - 1]!++)
  } while (
    s.bowls.some((c) => c.includes(perBowl)) ||
    torque(s).magnitude > RULES.START_MAX_T + RULES.EPSILON
  )
  return s
}

function copy(s: State): State {
  return {
    ...s,
    flags: { ...s.flags },
    bowls: s.bowls.map((c) => [...c]),
    holes: [...s.holes],
    store: [...s.store],
    pivot: { ...s.pivot },
    touched: [...s.touched],
    bag: [...s.bag],
  }
}

// Freeze the needle until the settle cue. In particular, lifting a bowl
// during playback must not send the needle toward the opposite rim.
function recorder(s: State, events: Event[]): Emit {
  let tilt = torque(s)
  return (cue) => {
    if (cue.type === 'settle' || cue.type === 'neglect' || cue.type === 'spill') tilt = torque(s)
    events.push({ ...cue, state: copy(s), tilt: { ...tilt } })
  }
}

function drops(c: Counts): Kind[] {
  return [...RULES.KINDS].reverse().flatMap((k) => Array<Kind>(c[k - 1]!).fill(k))
}

// Generate distinct multiset permutations, instead of permuting every
// individual peg then filtering out permutations of identical pieces.
function* orders(left: Counts, path: Kind[] = []): Generator<Kind[]> {
  if (!size(left)) {
    yield [...path]
    return
  }
  for (const kind of RULES.KINDS) {
    if (!left[kind - 1]) continue
    left[kind - 1]!--
    path.push(kind)
    yield* orders(left, path)
    path.pop()
    left[kind - 1]!++
  }
}

function distribute(s: State, move: Sow, emit?: Emit): number {
  const { origin, dir } = move
  const order = move.order ?? drops(s.bowls[origin]!)
  s.bowls[origin] = blank()
  emit?.({ type: 'sow', bowl: origin, dir })
  let landing = origin
  for (const kind of order) {
    landing = ring(landing + dir)
    if (landing === origin) landing = ring(landing + dir)
    s.bowls[landing]![kind - 1]!++
    emit?.({ type: 'drop', kind, bowl: landing })
  }
  return landing
}

function sow(s: State, move: Sow, emit?: Emit): number {
  const landing = distribute(s, move, emit)
  s.touched[move.origin] = s.touched[landing] = true
  emit?.({ type: 'mark', bowl: landing })
  if (s.bowls[landing]!.every(Boolean)) {
    const index = s.store.indexOf(Math.min(...s.store))
    s.store[index]!++
    emit?.({ type: 'bonus', kind: RULES.KINDS[index]!, bowl: landing })
  }
  return landing
}

function shifted(s: State, bowl: number): Point | undefined {
  if (!radii[bowl] || s.shifts >= RULES.SHIFT_USES) return
  const d = radial(bowl, RULES.SHIFT_STEP)
  const p = { x: s.pivot.x + d.x, y: s.pivot.y + d.y }
  if (Math.hypot(p.x, p.y) <= RULES.SHIFT_MAX_R + RULES.EPSILON) return p
}

function harvestOptions(
  before: State,
  landing: number,
  c: Counts,
): { kind: Kind; second?: Kind }[] {
  const kinds = RULES.KINDS.filter((kind) => c[kind - 1])
  if (kinds.length > 1 && before.flags.LOW_BOWL_HARVEST && lowest(before) === landing) {
    return kinds.flatMap((kind, i) => kinds.slice(i + 1).map((second) => ({ kind, second })))
  }
  return kinds.map((kind) => ({ kind }))
}

function choices(before: State, s: State, move: Sow, landing: number): Action[] {
  const out: Action[] = [{ ...move, type: 'decline' }]
  switch (landing % 4) {
    case 0:
      for (const option of harvestOptions(before, landing, s.bowls[landing]!)) {
        out.push({ ...move, type: 'harvest', ...option })
      }
      break
    case 1:
      for (const kind of RULES.KINDS) {
        if (!s.store[kind - 1]) continue
        s.holes.forEach((peg, hole) => {
          if (!peg) out.push({ ...move, type: 'set', kind, hole })
        })
      }
      break
    case 2:
      s.holes.forEach((peg, from) => {
        if (!peg) return
        out.push({ ...move, type: 'lift', from, to: null })
        s.holes.forEach((target, to) => {
          if (!target) out.push({ ...move, type: 'lift', from, to })
        })
      })
      break
    case 3:
      for (let bowl = 0; bowl < RULES.BOWLS; bowl++) {
        if (shifted(s, bowl)) out.push({ ...move, type: 'shift', bowl })
      }
  }
  return out
}

function checkMove(s: State, move: Sow) {
  if (isTerminal(s) || !directions(s, move.origin).includes(move.dir))
    throw new RangeError('Illegal sowing')
  if (move.order) {
    if (!s.flags.PEG_ORDER) throw new RangeError('Peg order is fixed')
    const counts = [...s.bowls[move.origin]!]
    for (const kind of move.order) {
      if (!counts[kind - 1]) throw new RangeError('Peg missing')
      counts[kind - 1]!--
    }
    if (counts.some(Boolean)) throw new RangeError('Incomplete order')
  }
}

export function preview(s: State, origin: number, dir: Direction, order?: Kind[]): Preview {
  const move = order ? { origin, dir, order } : { origin, dir }
  checkMove(s, move)
  const state = copy(s)
  const events: Event[] = []
  const landing = sow(state, move, recorder(state, events))
  return { state, events, landing, actions: choices(s, state, move, landing) }
}

export function legalActions(s: State): Action[] {
  if (isTerminal(s)) return []
  const out: Action[] = []
  const t = torque(s)
  for (let origin = 0; origin < RULES.BOWLS; origin++) {
    for (const dir of directions(s, origin, t)) {
      const permutations = s.flags.PEG_ORDER ? orders([...s.bowls[origin]!]) : [undefined]
      for (const order of permutations) {
        const move = order ? { origin, dir, order } : { origin, dir }
        const next = copy(s)
        const landing = sow(next, move)
        out.push(...choices(s, next, move, landing))
      }
    }
  }
  return out.length ? out : [{ type: 'skip' }]
}

// A direct legality check keeps simulations cheap while exploring hundreds
// of alternate set/lift targets. It also rejects stale UI and replay inputs.
function act(before: State, s: State, a: Sow & Effect, landing: number, emit?: Emit) {
  switch (a.type) {
    case 'decline':
      emit?.({ type: 'decline' })
      return
    case 'harvest': {
      const c = s.bowls[landing]!
      if (
        landing % 4 !== 0 ||
        !harvestOptions(before, landing, c).some(
          (option) => option.kind === a.kind && option.second === a.second,
        )
      )
        break
      for (const kind of [a.kind, a.second]) {
        if (!kind) continue
        const count = c[kind - 1]!
        s.store[kind - 1]! += count
        c[kind - 1] = 0
        emit?.({ type: 'harvest', bowl: landing, kind, count })
      }
      return
    }
    case 'set': {
      if (landing % 4 !== 1 || !s.store[a.kind - 1] || s.holes[a.hole] !== null) break
      s.store[a.kind - 1]!--
      s.holes[a.hole] = a.kind
      emit?.({ type: 'set', hole: a.hole, kind: a.kind })
      return
    }
    case 'lift': {
      const kind = s.holes[a.from]
      if (landing % 4 !== 2 || !kind || (a.to !== null && s.holes[a.to] !== null)) break
      s.holes[a.from] = null
      if (a.to === null) s.store[kind - 1]!++
      else s.holes[a.to] = kind
      emit?.({ type: 'lift', from: a.from, ...(a.to === null ? {} : { hole: a.to }), kind })
      return
    }
    case 'shift': {
      const pivot = shifted(s, a.bowl)
      if (landing % 4 !== 3 || !pivot) break
      s.pivot = pivot
      s.shifts++
      emit?.({ type: 'shift', bowl: a.bowl })
      return
    }
  }
  throw new RangeError('Illegal action for this landing')
}

function otherSower(s: State, emit?: Emit) {
  const t = torque(s)
  const heights = radii.map((_, i) => height(s, i, t))
  const limit = Math.max(...heights) - RULES.LEVEL_BAND - RULES.EPSILON
  const origin = heights.findIndex((h) => h >= limit)
  const options = directions(s, origin, t)
  if (!options.length) return
  const dir = options.sort((a, b) => ring(origin + a) - ring(origin + b))[0]!
  emit?.({ type: 'other', bowl: origin, dir })
  distribute(s, { origin, dir }, emit)
  emit?.({ type: 'settle' })
}

// The peg each bowl would gain if the round ended now: untouched bowls in
// index order take the next pegs of the Neglect sequence. Pure.
export function incoming(state: State): (Kind | undefined)[] {
  const s = copy(state)
  return s.touched.map((touched) => {
    if (touched) return undefined
    if (s.bagIndex === s.bag.length) {
      s.bag = shuffle(s, bag(RULES.NEGLECT_PER_KIND))
      s.bagIndex = 0
    }
    return s.bag[s.bagIndex++]!
  })
}

function roundEnd(s: State, emit?: Emit) {
  for (const [bowl, touched] of s.touched.entries()) {
    if (touched) continue
    if (s.bagIndex === s.bag.length) {
      s.bag = shuffle(s, bag(RULES.NEGLECT_PER_KIND))
      s.bagIndex = 0
    }
    const kind = s.bag[s.bagIndex++]!
    s.bowls[bowl]![kind - 1]!++
    emit?.({ type: 'neglect', bowl, kind })
  }
  const t = torque(s)
  if (t.magnitude > RULES.SPILL_T + RULES.EPSILON) {
    const bowl = lowest(s, t)
    const count = size(s.bowls[bowl]!)
    s.bowls[bowl] = blank()
    s.strain++
    emit?.({ type: 'spill', bowl, count })
  }
  if (s.flags.OTHER_SOWER) otherSower(s, emit)
  s.touched.fill(false)
  if (s.round === RULES.ROUNDS) s.finished = true
  else {
    s.round++
    s.sowing = 1
  }
}

/** Third argument is optional. Solvers can avoid materializing playback data. */
export function simulateAction(
  input: State,
  action: Action,
  playback = true,
): { state: State; events: Event[] } {
  if (isTerminal(input)) throw new RangeError('Game is over')
  const state = copy(input)
  const events: Event[] = []
  const emit = playback ? recorder(state, events) : undefined
  if (action.type === 'skip') {
    if (state.bowls.some(size)) throw new RangeError('Cannot skip a nonempty board')
    emit?.({ type: 'skip' })
  } else {
    checkMove(state, action)
    const landing = sow(state, action, emit)
    act(input, state, action, landing, emit)
  }
  emit?.({ type: 'settle' })
  if (state.sowing === RULES.SOWINGS_PER_ROUND) roundEnd(state, emit)
  else state.sowing++
  emit?.({ type: state.finished ? 'end' : 'advance' })
  return { state, events }
}

export function isTerminal(s: State): boolean {
  return s.finished
}

export function score(s: State): number {
  const level = isTerminal(s) && torque(s).magnitude <= RULES.LEVEL_FINAL + RULES.EPSILON
  return (
    Math.min(...s.store) * RULES.SET_VALUE -
    s.strain * RULES.STRAIN_COST +
    (level ? RULES.LEVEL_BONUS : 0)
  )
}
