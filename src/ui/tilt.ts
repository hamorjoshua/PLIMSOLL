import { RULES, type Point, type Tilt } from '../engine/index.ts'

// Rotation is measured in radians. In screen coordinates the low side
// points towards +x and +y. The gimbal approaches its stops under load.
const limit = Math.PI * 0.18
export function lean(t: Tilt, partial = false): Point {
  if (t.magnitude < RULES.EPSILON) return { x: 0, y: 0 }
  const angle = limit * Math.tanh((partial ? 5 : t.magnitude) / (0.75 * RULES.SPILL_T))
  return { x: (angle * t.x) / t.magnitude, y: (-angle * t.y) / t.magnitude }
}

type Motion = { angle: Point; speed: Point }

// Exact damped spring response. Carry angular momentum across successive
// landings, even when a new load arrives before the previous one settles.
export function advance(m: Motion, target: Point, seconds: number): Motion {
  const damping = 11,
    frequency = 15
  const decay = Math.exp(-damping * seconds)
  const cos = Math.cos(frequency * seconds) * decay
  const sin = (Math.sin(frequency * seconds) * decay) / frequency
  const axis = (k: keyof Point) => {
    const d = m.angle[k] - target[k],
      v = m.speed[k]
    return {
      angle: target[k] + d * cos + (v + damping * d) * sin,
      speed: v * cos - (damping * v + (damping ** 2 + frequency ** 2) * d) * sin,
    }
  }
  const x = axis('x'),
    y = axis('y')
  return { angle: { x: x.angle, y: y.angle }, speed: { x: x.speed, y: y.speed } }
}

const camera = 2250
const surface = 11
function pose(angle: Point, pivot: Point, unit: number) {
  const length = Math.hypot(angle.x, angle.y)
  const x = length ? angle.x / length : 0,
    y = length ? angle.y / length : 1
  const radians = Math.min(length, limit)
  const px = pivot.x * unit,
    py = pivot.y * unit
  // Rotate about the horizontal axle perpendicular to the load. Perspective
  // is applied last so the hub at the current pivot stays put on screen.
  const transform = `perspective(${camera * unit}px) translate(${px}px,${py}px) rotate3d(${-y},${x},0,${radians}rad) translate(${-px}px,${-py}px)`
  return { x, y, radians, transform }
}

let motion: Motion | undefined
let frame = 0
export function tiltBoard(target: Point, pivot: Point, speed: number) {
  cancelAnimationFrame(frame)
  const board = document.getElementById('board')!
  const unit = board.getBoundingClientRect().width / 640
  const needle = document.getElementById('needle')!
  const light = document.getElementById('light')!
  const still = { angle: target, speed: { x: 0, y: 0 } }
  const instant = speed === 2 || matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!motion || instant) motion = still
  const hits = Array.from(board.querySelectorAll<SVGCircleElement>('.hit'), (circle) => {
    const group = circle.parentNode as SVGGElement
    const { e: x, f: y } = group.transform.baseVal.getItem(0).matrix
    return { circle, x, y, r: circle.r.baseVal.value }
  })
  board.style.setProperty('--unit', unit + 'px')
  board.style.setProperty('--surface', String(surface))
  let last = performance.now()
  function draw(time: number) {
    const dt = Math.max(0, time - last) / (1000 * (speed + 1))
    last = time
    const m = advance(motion!, target, dt)
    const moving =
      Math.hypot(m.angle.x - target.x, m.angle.y - target.y, m.speed.x / 18, m.speed.y / 18) >
      0.0006
    motion = moving ? m : still
    const { x, y, radians, transform } = pose(motion.angle, pivot, unit)
    board.style.setProperty('--lean', transform)
    const sine = Math.sin(radians),
      cosine = Math.cos(radians)
    const deg = (Math.atan2(y, x) * 180) / Math.PI
    light.setAttribute('gradientTransform', `rotate(${deg})`)
    // The needle traces the physical lean, including the small rebound.
    const length = (168 * radians) / limit
    const shoulder = length * 0.72
    needle.setAttribute('transform', `rotate(${deg + 90})`)
    needle.setAttribute(
      'd',
      length < 1 ? '' : `M-6 0L-3 -${shoulder}H-9L0 -${length}L9 -${shoulder}H3L6 0Z`,
    )
    board.style.setProperty('--light', String(sine))
    board.style.setProperty('--shade-x', -x * sine * 6 + '%')
    board.style.setProperty('--shade-y', -y * sine * 6 + '%')
    // Foreshortening is strongest along the downhill axis. Enlarge only the
    // transparent hit area, keeping the art at its physical size.
    const min = 22.5 / unit
    const center = pivot.x * x + pivot.y * y
    for (const hit of hits) {
      const along = hit.x * x + hit.y * y - center
      const depth = 1 + (along * sine - surface * cosine) / camera
      // Derivative of the perspective projection along the downhill axis.
      const scale = (cosine - (surface + center * sine) / camera) / (depth * depth)
      const r = Math.max(hit.r, Math.ceil(min / Math.min(scale, 1 / depth)))
      if (hit.circle.r.baseVal.value !== r) hit.circle.r.baseVal.value = r
    }
    if (moving) frame = requestAnimationFrame(draw)
  }
  draw(last)
}
