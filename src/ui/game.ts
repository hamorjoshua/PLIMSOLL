import { Session } from './session.ts'
import { landingTime, tiltBoard } from './tilt.ts'
import {
  each,
  sprite,
  group,
  scale,
  mark,
  radial,
  target,
  svg,
  piece,
  stats,
  stat,
  prompt,
  btn,
  icon,
  picture,
} from './art.ts'
import {
  RULES as C,
  torque,
  lowest,
  directions,
  holePoint,
  preview,
  incoming,
  score,
  simulateAction,
  type Event,
  type State,
  type Kind,
  type Counts,
  type Direction,
  type Action,
  type Preview,
} from '../engine/index.ts'

const words = ['Harvest', 'Set', 'Lift', 'Shift']
const guide = [
  'Take every piece of one cargo type from the landing bay into your store.',
  'Put one stored piece into an empty hole. Outer holes pull harder than inner holes.',
  'Move an interior piece to another hole or return it to your store.',
  'Move the pivot toward any bay. You can shift three times per game.',
]
const instructions = `<h3>Keep the hold level</h3>
<p>Collect sets of three different cargo types. Each piece adds its own weight to the tilt.</p>
<div class="weights"><span>${piece(1)} Bale · 1</span><span>${piece(2)} Cask · 2</span><span>${piece(3)} Iron · 3</span></div>
<h3>Sow the cargo</h3>
<p>Tap a bay to see the route. Tap again to drop one piece in each bay downhill, heaviest first. On level ground, choose a direction.</p>
<p>The last piece activates its bay. If that bay holds all three types, you get a bonus piece of the type you have least of.</p>
<h3>Watch the tilt</h3>
<p>Each round has three sowings. A dot marks each starting and landing bay. Numbers show the weight each untouched bay gains at the end of the round.</p>
<p>If tilt exceeds 10, the lowest bay spills and you take one strain.</p>
<h3>Scoring</h3>
<p>After 12 rounds, score 1 point per set in your store. Subtract 2 per strain and add 3 if the final tilt is 2 or less.</p>`
const R = 244
let origin = -1,
  stage: Preview | undefined,
  selected = -1,
  order: Kind[] = []
const game = new Session({
  name: 'Balance',
  first: 272,
  words,
  guide,
  instructions,
  render,
  key,
  hold,
  experiments: {
    PEG_ORDER: 'Choose the drop order',
    LOW_BOWL_HARVEST: 'Harvest two types at the lowest bay',
    OTHER_SOWER: 'Extra sowing from the highest bay',
  },
  pending: () => origin !== -1,
  clear: () => {
    origin = selected = -1
    stage = undefined
    order = []
  },
})

const amount = (b: Counts) => b[0] + b[1] + b[2]
const pieces = (b: Counts) => C.KINDS.flatMap((k) => Array<Kind>(b[k - 1]!).fill(k))
const cargo = ['cargo-1-bale', 'cargo-2-cask', 'cargo-3-iron']
function stack(b: Counts, ghost = false) {
  const list = pieces(b)
  const many = list.length > 6
  if (many)
    return C.KINDS.map((_, j) =>
      b[j]
        ? sprite(cargo[j]!, 31, (j - 1) * 28, 7) +
          `<text x="${(j - 1) * 28}" y="35" text-anchor="middle" font-size="17">${b[j]}</text>`
        : '',
    ).join('')
  return list
    .map((k, j) => {
      const rows = list.length > 4
      const rowSize = rows ? (j < 3 ? 3 : list.length - 3) : list.length
      const factor = rows ? 0.79 : list.length === 4 ? 0.81 : 1
      const x = ((rows ? j % 3 : j) - (rowSize - 1) / 2) * 29 * factor
      const y = (rows ? (j < 3 ? 5 : 24) : 16) - Math.abs(x) * 0.11
      return group(
        { x, y },
        `<g transform="rotate(${[5, -4, 3, -6, 6, 0][j]})">${sprite(cargo[k - 1] + (ghost ? '-ghost' : ''), (31 + k * 2) * factor)}</g>`,
      )
    })
    .join('')
}
function trail(move: Preview) {
  const d = move.events[0]!.dir!
  return move.events
    .map((e) => {
      if (e.type !== 'drop') return ''
      const angle = (e.bowl! - d / 2) * 45
      return `<g transform="rotate(${angle})"><path d="M-43 -240 Q0 -249 43 -240" stroke="#ffebad" fill="none" stroke-width="5" stroke-dasharray="8 5"/>${sprite(d > 0 ? 'dir-cw' : 'dir-ccw', 48, 0, -244)}</g>`
    })
    .join('')
}
function render(event?: Event, peek?: Preview, partial = false, motionMs = 0) {
  const s = event?.state ?? (!partial && peek ? peek.state : (stage?.state ?? game.state))
  const t = event?.tilt ?? torque(peek?.state ?? (stage ? game.state : s))
  const low = lowest(s, t),
    pivot = scale(s.pivot, R)
  const risk = !partial && t.magnitude > C.SPILL_T + C.EPSILON
  const a = event ? [] : (stage?.actions ?? [])
  const active = !event && !s.finished && !peek
  // Only reveal the route here. A full hold preview can also reveal the future tilt.
  const ready = origin >= 0 && (!s.flags.PEG_ORDER || order.length === amount(s.bowls[origin]!))
  const aims =
    active && !stage && ready
      ? directions(s, origin).map((d) => preview(s, origin, d, order.length ? order : undefined))
      : []
  const landings = aims.map((p) => p.landing)
  const next = !event && !stage ? incoming(s) : []
  function hole(i: number) {
    const k = s.holes[i]
    const enabled =
      active &&
      a.some(
        (v) =>
          (v.type === 'set' && v.kind === selected && v.hole === i) ||
          (v.type === 'lift' && (v.from === i || (v.from === selected && v.to === i))),
      )
    return target(
      scale(holePoint(i), R),
      enabled ? 'hole-' + i : '',
      k ? 'Lift weight ' + k : 'Place in hole ' + (i + 1),
      (enabled ? sprite(selected === i && k ? 'ring-selected' : 'ring-target', 46) : '') +
        (k ? sprite(cargo[k - 1]!, 36) : enabled ? sprite('plus', 25) : ''),
      20,
    )
  }
  document.querySelector('#inner-holes')!.innerHTML = each(C.INNER_HOLES, hole)
  document.querySelector('#outer-holes')!.innerHTML = each(C.BOWLS, (i) => hole(i + C.INNER_HOLES))
  const bays = each(8, (i) => {
    const b = s.bowls[i]!
    const chosen = event ? event.bowl === i : i === (peek?.landing ?? stage?.landing ?? origin)
    const shift = a.some((v) => v.type === 'shift' && v.bowl === i)
    const enabled = active && (stage ? shift : amount(b) > 0)
    const angle = i * 45,
      word = words[i % 4]!
    let load = stack(b, !!peek && !partial)
    if (event?.type === 'drop' && chosen) {
      const before: Counts = [...b]
      before[event.kind! - 1]!--
      load = `<g id="before-drop" opacity="0">${stack(before)}</g><g id="after-drop">${load}</g>`
    }
    return target(
      radial(angle, R),
      enabled ? 'bowl-' + i : '',
      word +
        ' bay ' +
        (i + 1) +
        ', ' +
        amount(b) +
        ' cargo units' +
        (next[i] ? ', incoming weight ' + next[i] : ''),
      sprite('bay', 114, 0, 0, 114, 'class="bay"') +
        mark(word, 49, 0, -23, chosen ? '-active' : '') +
        load +
        (landings.includes(i)
          ? sprite('ring-landing', 129)
          : chosen
            ? sprite('ring-selected', 121)
            : shift
              ? sprite('ring-target', 122)
              : '') +
        (s.touched[i]
          ? group(radial(angle + 53, 52), sprite('marker-touched', 22))
          : next[i]
            ? group(
                radial(angle + 53, 54),
                `<circle class="incoming" r="13"/><text class="weight" text-anchor="middle" y="7">${next[i]}</text>` +
                  `<title>Gains weight ${next[i]} at round end</title>`,
              )
            : '') +
        (i === low ? group(radial(angle, 69), sprite('marker-low', 46)) : '') +
        (event?.type === 'spill' && chosen
          ? sprite('surge', 97, 0, 14, 33) + sprite('crack', 73)
          : ''),
      52,
    )
  })
  const route = (peek && !partial ? trail(peek) : '') + aims.map(trail).join('')
  document.querySelector('#bays')!.innerHTML = bays + route
  document.querySelector('#needle')!.setAttribute('fill', risk ? '#be2e12' : '#132330')
  const caption = `<span class="row">Tilt <b>${partial ? '?' : t.magnitude.toFixed(1)}</b></span>
    <span class="gauge" style="--tilt:${(Math.min(C.SPILL_T + 1, t.magnitude) / (C.SPILL_T + 1)) * 100}%">
    <span class="track">${partial ? '' : '<i></i>'}</span><span>${C.SPILL_T}</span></span>
    ${risk ? '<span class="alert">Spills at round end</span>' : '<span class="row">' + icon('low', 18) + 'Low point</span>'}`
  const sets = Math.min(...s.store)
  const details =
    stats(
      stat('Round', s.round, 12),
      stat('Score', score(s), game.target),
      stat('Strain', s.strain, undefined, s.strain ? picture('crack', 22, 'chip') : ''),
    ) +
    '<div class="store"><span class="label">Store</span>' +
    s.store.map((n, i) => `<span class="resource">${piece(i + 1)} ${n}</span>`).join('') +
    `<span class="sets">${sets} ${sets === 1 ? 'set' : 'sets'}</span></div>`

  game.display(
    caption,
    details,
    event
      ? prompt(eventTitle(event), 'Tap anywhere to skip playback.', '', 'round')
      : peek
        ? prompt(
            'Sowing preview',
            partial ? 'Direction of lean' : 'Drop path and tilt before the landing action.',
            '',
            'eye',
          )
        : controls(s),
  )
  tiltBoard(
    t,
    pivot,
    partial,
    motionMs * game.motionSpeed,
    event?.type === 'drop' ? { bowl: event.bowl!, weight: event.kind! } : undefined,
  )
}
function eventTitle(e: Event) {
  switch (e.type) {
    case 'spill':
      return 'Spill · +1 strain'
    case 'bonus':
      return 'Three cargo types · +1 piece'
    case 'drop':
      return 'Dropping weight ' + e.kind
    case 'neglect':
      return 'Untouched bays gain pieces'
    case 'settle':
      return 'Settling the plate'
    case 'other':
      return 'The other sower'
    default:
      return e.type[0]!.toUpperCase() + e.type.slice(1)
  }
}
function controls(s: State) {
  if (stage) {
    const { landing, actions } = stage
    const word = words[landing % 4]!
    const bonus = stage.events.some((e) => e.type === 'bonus') ? ' · +1 bonus piece' : ''
    if (actions.length === 1)
      return prompt(
        word + bonus,
        [
          '',
          'No stored piece or empty hole available.',
          'No interior piece to lift.',
          'All three shifts used.',
        ][landing % 4]!,
        btn('decline', 'Continue', 'primary'),
        word,
      )
    let message = '',
      buttons = ''
    if (word === 'Harvest') {
      message = 'Take every piece of one cargo type.'
      buttons = actions
        .map((v, i) => {
          if (v.type !== 'harvest') return ''
          if (v.second) message = 'Take two types from the lowest bay.'
          return btn(
            'take-' + i,
            piece(v.kind) + (v.second ? piece(v.second) : ' × ' + s.bowls[landing]![v.kind - 1]),
          ).replace(
            '<button',
            '<button aria-label="Harvest weight ' +
              v.kind +
              (v.second ? ' and ' + v.second : '') +
              '"',
          )
        })
        .join('')
    }
    if (word === 'Set') {
      message =
        selected === -1
          ? 'Choose a stored piece, then an empty hole.'
          : 'Tap an empty hole to set this piece.'
      buttons = s.store
        .map((n, i) =>
          n
            ? btn('peg-' + (i + 1), piece(i + 1) + (selected === i + 1 ? icon('check', 16) : ''))
            : '',
        )
        .join('')
    }
    if (word === 'Lift') {
      message =
        selected === -1
          ? 'Tap an interior piece to lift it.'
          : 'Tap an empty hole or return the piece to your store.'
      if (selected !== -1) buttons = btn('store', 'Return to store', 'primary')
    }
    if (word === 'Shift')
      message =
        'Tap a bay to move the pivot toward it. ' + (C.SHIFT_USES - s.shifts) + ' shifts left.'
    return prompt(word + bonus, message, buttons + btn('decline', 'Decline'), word)
  }
  if (!s.bowls.some(amount))
    return prompt('Empty plate', 'Skip this sowing.', btn('skip', 'Skip', 'primary'))
  if (origin === -1)
    return prompt(
      'Choose a bay <span class="sow" title="Sowing ' +
        s.sowing +
        ' of 3">' +
        each(3, (i) => '<i class="' + (i < s.sowing ? 'filled' : '') + '"></i>') +
        '</span>',
      s.sowing === 3
        ? 'Last sowing. Untouched bays gain cargo, then the low bay spills if tilt exceeds 10.'
        : 'Tap a bay to see the route. Tap it again to sow the cargo downhill.',
    )
  const dirs = directions(s, origin),
    n = amount(s.bowls[origin]!)
  if (s.flags.PEG_ORDER && order.length < n) {
    const left = [...s.bowls[origin]!]
    for (const k of order) left[k - 1]!--
    return prompt(
      'Drop order',
      'Choose piece ' + (order.length + 1) + ' of ' + n + '.',
      left.map((n, i) => (n ? btn('order-' + (i + 1), piece(i + 1) + ' × ' + n) : '')).join('') +
        btn('cancel', 'Cancel'),
    )
  }
  const title = 'Sow ' + n + (n === 1 ? ' piece' : ' pieces')
  return prompt(
    title,
    dirs.length === 1
      ? 'Downhill, landing on ' +
          words[preview(s, origin, dirs[0]!).landing % 4] +
          '. Tap again or confirm.'
      : 'Both sides are level. Choose a direction.',
    dirs
      .map((d) =>
        btn(
          d === 1 ? 'dir-cw' : 'dir-ccw',
          icon(d === 1 ? 'cw' : 'ccw', 18) +
            (dirs.length === 1
              ? d === 1
                ? 'Clockwise'
                : 'Counterclockwise'
              : d === 1
                ? 'CW'
                : 'CCW'),
          'primary',
        ),
      )
      .join('') + btn('cancel', 'Cancel'),
    'round',
  )
}
function hold(k: string, on: boolean) {
  if (!on || stage) return render(undefined, undefined, false, 300)
  const i = k.startsWith('bowl') ? Number(k.split('-')[1]) : origin
  const dirs = directions(game.state, i)
  if (k.startsWith('bowl') && dirs.length !== 1) return
  const dir = k.startsWith('dir') ? (k === 'dir-cw' ? 1 : -1) : dirs[0]!
  render(
    undefined,
    preview(
      game.state,
      i,
      dir,
      i === origin && order.length === amount(game.state.bowls[i]!) ? order : undefined,
    ),
    game.preview === 'partial',
    300,
  )
}
async function playback(events: Event[]) {
  let previous: number | undefined
  let direction = 1
  await game.play(events, (e) => {
    const ms =
      (
        {
          drop: 245,
          bonus: 420,
          sow: 140,
          neglect: 125,
          settle: 520,
          spill: 680,
          other: 400,
          harvest: 230,
          set: 230,
          lift: 230,
          shift: 230,
        } as Record<string, number>
      )[e.type] ?? 0
    if (ms) render(e, undefined, false, ms)
    if (e.type === 'sow') {
      direction = e.dir!
      previous = e.bowl
    }
    if (e.type === 'drop' && previous !== undefined) {
      const next = e.bowl!
      const start = previous * 45
      const steps = (8 + direction * (next - previous)) % 8
      const field = document.querySelector('#bays')!
      const flight = ms * game.motionSpeed * landingTime
      // Swap stacks on contact so the falling piece only appears once.
      document.querySelector('#before-drop')!.animate([{ opacity: 1 }, { opacity: 1 }], flight)
      document.querySelector('#after-drop')!.animate([{ opacity: 0 }, { opacity: 0 }], flight)
      const bead = sprite(cargo[e.kind! - 1]!, 42, 0, -R)
      field.insertAdjacentHTML('beforeend', '<g id="drop" opacity="0">' + bead + '</g>')
      field.lastElementChild!.animate(
        [
          { transform: 'rotate(' + start + 'deg)', opacity: 1 },
          { transform: 'rotate(' + (start + direction * steps * 45) + 'deg)', opacity: 1 },
        ],
        { duration: flight, easing: 'ease-out' },
      )
      previous = next
    }
    return ms
  })
}
async function sow(dir: Direction) {
  stage = preview(game.state, origin, dir, order.length ? order : undefined)
  await playback(stage.events)
  render()
}
async function act(a: Action) {
  const result = simulateAction(game.state, a)
  await playback(result.events.slice(stage?.events.length ?? 0))
  game.commit(result.state)
}
function key(k: string) {
  const [method, index] = k.split('-'),
    i = Number(index)
  if (stage) {
    const actions = stage.actions
    if (k === 'decline') return act(actions[0]!)
    if (method === 'take') return act(actions[i]!)
    if (method === 'peg') selected = i
    if (method === 'hole' && stage.state.holes[i]) selected = i
    const action = actions.find(
      (a) =>
        (a.type === 'shift' && method === 'bowl' && a.bowl === i) ||
        (a.type === 'lift' && a.from === selected && a.to === (k === 'store' ? null : i)) ||
        (a.type === 'set' && method === 'hole' && a.kind === selected && a.hole === i),
    )
    if (action) return act(action)
  } else if (method === 'bowl') {
    if (origin !== i) {
      origin = i
      order = []
    } else if (!game.state.flags.PEG_ORDER || order.length === amount(game.state.bowls[i]!)) {
      const dirs = directions(game.state, i)
      if (dirs.length === 1) return sow(dirs[0]!)
    }
  } else if (method === 'dir') return sow(k === 'dir-cw' ? 1 : -1)
  else if (method === 'order') order.push(i as Kind)
  else if (k === 'skip') return act({ type: 'skip' })
  else if (k === 'cancel') game.game.clear()
  render()
}
const gimbal = `<g id="gimbal">
  ${sprite('clinometer', 296)}
  <path id="needle" stroke="#f9e5bf" stroke-width="2"/>
  ${sprite('pivot-hub', 39)}
</g>`
// Split overlapping touch targets halfway between the two rings on small screens.
const holes = `<clipPath id="inner-ring"><circle r="${(R * (C.R_IN + C.R_OUT)) / 2}"/></clipPath>
  <g id="outer-holes"/><g id="inner-holes" clip-path="url(#inner-ring)"/>`
game.init(`<div id="field" role="group" aria-label="Game board">
  <div class="rim base"></div><div class="rim steel"></div>
  <div class="rim brass"></div><div class="rim band"></div>
  ${picture('board-hold', 640, 'timber')}
  <div id="light"></div>
  ${svg(gimbal + holes, 'plate')}
  ${svg('', 'bays')}
</div>`)
