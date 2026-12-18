import { Session } from './session.ts'
import {
  each,
  disc,
  colors,
  group,
  scale,
  mark,
  radial,
  ticks,
  line,
  ink,
  white,
  gold,
  danger,
  target,
  svg,
  piece,
  stats,
  stat,
  prompt,
  btn,
  icon,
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
  'Take every peg of one color from the landing bowl into your store.',
  'Put one stored peg into an empty hole. Outer holes pull harder than inner holes.',
  'Move an interior peg to another hole or return it to your store.',
  'Move the pivot toward any bowl. You can shift three times per game.',
]
const instructions = `<p><b>Collect sets of three colors and keep the plate level.</b> Tap a bowl twice to sow all its pegs downhill, one per bowl, heaviest first. Choose a direction if both sides are level.</p>
<p>The last peg activates its bowl. Land on all three colors for a bonus peg of your least stored kind. The weights are ${piece(1)} 1, ${piece(2)} 2 and ${piece(3)} 3.</p>
<p>Each round has three sowings. Starting and landing bowls get a dot. Every other bowl shows the peg it will gain at round end. If tilt exceeds 10, the lowest bowl spills and you take one strain.</p>
<p>After 12 rounds each stored set scores 1 point. Subtract 2 per strain and add 3 for final tilt at or below 2.</p>`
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
    LOW_BOWL_HARVEST: 'Harvest two colors at the lowest bowl',
    OTHER_SOWER: 'Extra sowing from the highest bowl',
  },
  pending: () => origin !== -1,
  clear: () => {
    origin = selected = -1
    stage = undefined
    order = []
  },
})

const amount = (b: Counts) => b[0] + b[1] + b[2]
const pegs = (b: Counts) => C.KINDS.flatMap((k) => Array<Kind>(b[k - 1]!).fill(k))
function dots(b: Counts) {
  const list = pegs(b)
  if (list.length > 6) {
    return C.KINDS.map((k, i) =>
      b[i]
        ? disc(7 + k * 1.6, colors[i], ink, 1.6, (i - 1) * 25, 8) +
          `<text x="${(i - 1) * 25}" y="35" font-size="16" text-anchor="middle">${b[i]}</text>`
        : '',
    ).join('')
  }
  const r = list.length <= 3 ? 1 : list.length === 4 ? 0.76 : 0.74
  return list
    .map((k, i) => {
      const row = list.length <= 4 ? list.length : i < 3 ? 3 : list.length - 3
      const col = list.length > 4 ? i % 3 : i
      const x = (col - (row - 1) / 2) * 27 * r
      const y = list.length > 4 ? (i < 3 ? 5 : 25) : 14 - (Math.abs(x) > 20 ? 3 : 0)
      return disc((5.6 + 2.55 * k) * r, colors[k - 1], ink, 1.9, x, y)
    })
    .join('')
}
const plate =
  disc(285, '#95d3c2', ink, 3) +
  disc(275, 'none', ink, 1.6) +
  disc(213, '#e4f0e5', ink, 2.5) +
  ticks(120, 270, 7, 14, 5) +
  disc(204, 'none', '#72988f', 1.3) +
  each(8, (i) => line(radial(i * 45 + 22.5, 213), radial(i * 45 + 22.5, 275), ink, 1.7)) +
  each(8, (i) => line(radial(i * 45, 11), radial(i * 45, 204), '#a2b8ad', 1.1)) +
  [C.R_IN, C.R_OUT]
    .map((r) => disc(R * r, 'none', '#829f95', 1.5, 0, 0, 'stroke-dasharray="5 6"'))
    .join('') +
  each(8, (i) => group(radial(i * 45 + 22.5, 237), disc(4.6, white, ink, 1.6)))
// Direction arrows occupy the gaps on the rim, clear of the pegs.
function trail(move: Preview) {
  const start = move.events[0]!
  const d = start.dir!
  let result = ''
  for (const event of move.events) {
    if (event.type !== 'drop') continue
    const end = event.bowl!
    const angle = (end - d / 2) * 45
    result += group(
      radial(angle, 238),
      disc(16, gold, ink, 2) +
        `<g transform="rotate(${angle + (d === 1 ? 0 : 180)})">${mark('right', 21)}</g>`,
    )
  }
  return result
}
function render(event?: Event, peek?: Preview, partial = false) {
  const s = event?.state ?? (!partial && peek ? peek.state : (stage?.state ?? game.state))
  const t = event?.tilt ?? torque(peek?.state ?? (stage ? game.state : s))
  const low = lowest(s, t),
    pivot = scale(s.pivot, R)
  const length = partial ? 82 : Math.min(172, t.magnitude * 13.6)
  const deg = (Math.atan2(t.x, t.y) * 180) / Math.PI
  const risk = !partial && t.magnitude > C.SPILL_T
  const arrow = risk ? danger : ink
  const a = event ? [] : (stage?.actions ?? [])
  const active = !event && !s.finished && !peek
  // While a bowl is selected, show where each legal sowing goes and lands.
  // Only the path is shown, never the tilt it produces.
  const aims =
    !event && !peek && !stage && origin >= 0 && !s.flags.PEG_ORDER
      ? directions(s, origin).map((d) => preview(s, origin, d))
      : []
  const landings = aims.map((p) => p.landing)
  const next = !event && !stage ? incoming(s) : []
  const body =
    plate +
    (peek && !partial ? trail(peek) : '') +
    aims.map(trail).join('') +
    group(
      pivot,
      disc(136, 'none', danger, 1.9, 0, 0, 'stroke-dasharray="6 6"') +
        `<g transform="rotate(${deg})">${length > 1 ? line({ x: 0, y: 0 }, { x: 0, y: -length }, arrow, 5) + `<path d="M0 -${length + 5}l-8 13h16Z" fill="${arrow}"/>` : ''}</g>` +
        disc(16, white, ink, 2.5) +
        disc(10, ink) +
        disc(4, gold),
    ) +
    each(12, (i) => {
      const k = s.holes[i],
        enabled =
          active &&
          a.some(
            (v) =>
              (v.type === 'set' && v.kind === selected && v.hole === i) ||
              (v.type === 'lift' && (v.from === i || (v.from === selected && v.to === i))),
          )
      const highlight = enabled ? disc(18, gold, ink, 2) : ''
      return target(
        scale(holePoint(i), R),
        enabled ? 'hole-' + i : '',
        k ? 'Lift weight ' + k : 'Place in hole ' + (i + 1),
        highlight +
          (k
            ? disc(9 + 2 * k, colors[k - 1], ink, 2) +
              (selected === i && stage?.landing! % 4 === 2 ? disc(19, 'none', ink) : '')
            : enabled
              ? mark('plus', 21)
              : disc(10, '#96b7aa', ink, 1.6) + disc(5.4, ink)),
        19,
      )
    }) +
    each(8, (i) => {
      const b = s.bowls[i]!,
        touched = s.touched[i],
        chosen = event ? event.bowl === i : i === (peek?.landing ?? stage?.landing ?? origin)
      const shift = a.some((v) => v.type === 'shift' && v.bowl === i)
      const enabled = active && (stage ? shift : amount(b) > 0)
      const angle = i * 45
      const word = words[i % 4]!
      return target(
        radial(angle, R),
        enabled ? 'bowl-' + i : '',
        word + ' bowl ' + (i + 1) + ', ' + amount(b) + ' pegs',
        (chosen ? disc(54, event?.type === 'spill' ? danger : gold, ink, 2) : '') +
          disc(48, chosen ? '#ffecb8' : shift ? '#ffe49c' : white, ink, 2.7, 0, 0, 'class="bowl"') +
          mark(word, 29, 0, -18) +
          dots(b) +
          (landings.includes(i)
            ? disc(56, 'none', ink, 2.2, 0, 0, 'stroke-dasharray="7 5"')
            : '') +
          (touched
            ? group(radial(angle + 38, 46), disc(6, ink, white, 1.5))
            : next[i]
              ? group(
                  radial(angle + 38, 46),
                  disc(12, white, ink, 1.5) +
                    disc(3.6 + 1.6 * next[i]!, colors[next[i]! - 1], ink, 1.3) +
                    `<title>Gains weight ${next[i]} at round end</title>`,
                )
              : '') +
          (i === low
            ? `<path transform="rotate(${angle})" d="M-13 -71H13L0 -54Z" fill="${risk ? danger : gold}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>`
            : ''),
        48,
      )
    })
  const tilt = partial ? '?' : t.magnitude.toFixed(1)
  const caption = `<span class="row ${risk && !partial ? 'alert' : ''}">${icon('tilt')} Tilt <b>${tilt} / 10</b></span><span class="track"><i class="${risk ? 'risk' : ''}" style="width:${partial ? 0 : Math.min(100, t.magnitude * 10)}%"></i></span><span class="divider"></span>${risk && !partial ? '<span class="row alert">Spills at round end</span>' : `<span class="row">${icon('low', 17)} Low point</span>`}`
  const details =
    stats(
      stat('Round', s.round, 12, 'round'),
      stat('Score', score(s), game.target, 'Draw'),
      stat('Strain', s.strain, undefined, 'strain'),
    ) +
    '<div class="store"><span class="label">Store</span>' +
    s.store.map((n, i) => `<span class="resource">${piece(i + 1)} ${n}</span>`).join('') +
    `<span class="sets">${Math.min(...s.store)} ${Math.min(...s.store) === 1 ? 'set' : 'sets'}</span></div>`
  game.display(
    svg(body),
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
}
function eventTitle(e: Event) {
  switch (e.type) {
    case 'spill':
      return 'Spill · +1 strain'
    case 'bonus':
      return 'Three colors · +1 peg'
    case 'drop':
      return 'Dropping weight ' + e.kind
    case 'neglect':
      return 'Untouched bowls gain pegs'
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
    const bonus = stage.events.some((e) => e.type === 'bonus') ? ' · +1 bonus peg' : ''
    if (actions.length === 1)
      return prompt(
        word + bonus,
        [
          '',
          'No stored peg or empty hole available.',
          'No interior peg to lift.',
          'All three shifts used.',
        ][landing % 4]!,
        btn('decline', 'Continue', 'primary'),
        word,
      )
    let message = '',
      buttons = ''
    if (word === 'Harvest') {
      message = 'Take every peg of one color.'
      buttons = actions
        .map((v, i) => {
          if (v.type !== 'harvest') return ''
          if (v.second) message = 'Take two colors from the lowest bowl.'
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
          ? 'Choose a stored peg, then an empty hole.'
          : 'Tap an empty hole to set this peg.'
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
          ? 'Tap an interior peg to lift it.'
          : 'Tap an empty hole or return the peg to your store.'
      if (selected !== -1) buttons = btn('store', 'Return to store', 'primary')
    }
    if (word === 'Shift')
      message =
        'Tap a bowl to move the pivot toward it. ' + (C.SHIFT_USES - s.shifts) + ' shifts left.'
    return prompt(word + bonus, message, buttons + btn('decline', 'Decline'), word)
  }
  if (!s.bowls.some(amount))
    return prompt('Empty plate', 'Skip this sowing.', btn('skip', 'Skip', 'primary'))
  if (origin === -1)
    return prompt(
      'Choose a bowl <span class="sow" title="Sowing ' +
        s.sowing +
        ' of 3">' +
        each(3, (i) => '<i class="' + (i < s.sowing ? 'filled' : '') + '"></i>') +
        '</span>',
      s.sowing === 3
        ? 'Last sowing this round. Then untouched bowls gain the pegs shown, and a tilt over 10 spills the low bowl.'
        : 'Tap a bowl to select it, then tap again to sow its pegs downhill.',
    )
  const dirs = directions(s, origin),
    n = amount(s.bowls[origin]!)
  if (s.flags.PEG_ORDER && order.length < n) {
    const left = [...s.bowls[origin]!]
    for (const k of order) left[k - 1]!--
    return prompt(
      'Drop order',
      'Choose peg ' + (order.length + 1) + ' of ' + n + '.',
      left.map((n, i) => (n ? btn('order-' + (i + 1), piece(i + 1) + ' × ' + n) : '')).join('') +
        btn('cancel', 'Cancel'),
    )
  }
  const title = 'Sow ' + n + (n === 1 ? ' peg' : ' pegs')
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
  if (!on || stage) return render()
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
  )
}
async function playback(events: Event[]) {
  let previous: number | undefined
  let direction = 1
  await game.play(events, (e) => {
    const ms =
      (
        {
          drop: 190,
          bonus: 420,
          sow: 140,
          neglect: 125,
          settle: 235,
          spill: 680,
          other: 400,
          harvest: 230,
          set: 230,
          lift: 230,
          shift: 230,
        } as Record<string, number>
      )[e.type] ?? 0
    if (ms) render(e)
    if (e.type === 'sow') {
      direction = e.dir!
      previous = e.bowl
    }
    if (e.type === 'drop' && previous !== undefined) {
      const next = e.bowl!
      const start = previous * 45
      const steps = (8 + direction * (next - previous)) % 8
      const field = document.querySelector('#field')!
      const bead = disc(6 + e.kind! * 2.5, colors[e.kind! - 1], ink, 2, 0, -R)
      field.insertAdjacentHTML('beforeend', '<g id="drop">' + bead + '</g>')
      field.lastElementChild!.animate(
        [
          { transform: 'rotate(' + start + 'deg)' },
          { transform: 'rotate(' + (start + direction * steps * 45) + 'deg)' },
        ],
        { duration: ms * (game.prefs.speed + 1), easing: 'ease-out', fill: 'forwards' },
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
game.init()
