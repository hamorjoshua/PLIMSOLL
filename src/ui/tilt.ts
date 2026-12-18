import { RULES, type Point, type Tilt } from '../engine/index.ts'
import { radial, xy } from './art.ts'

const maxAngle = 22
export const landingTime = 0.6

// Angular deflection in screen coordinates. Make ordinary loads readable
// and limit foreshortening even when the spill threshold is far exceeded.
export function lean(t: Tilt, partial = false): Point {
  if (t.magnitude < RULES.EPSILON) return { x: 0, y: 0 }
  const load = partial ? 6 : t.magnitude
  const angle = (maxAngle * load) / Math.hypot(load, 6.3)
  return { x: (angle * t.x) / t.magnitude, y: (-angle * t.y) / t.magnitude }
}

// Unit step response of a damped spring, with one small overshoot.
export function settle(f: number) {
  if (f >= 1) return 1
  return 1 - Math.exp(-7 * f) * (Math.cos(7 * f) + Math.sin(7 * f))
}

function mix(a: Point, b: Point, f: number) {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
}

type Drop = { bowl: number; weight: number }

// Give each impact a short, weight-dependent dip without changing the
// instrument reading. The engine holds that reading until the settle cue.
export function impact(drop: Drop, f: number) {
  const time = Math.max(0, (f - landingTime) / (1 - landingTime))
  return radial(drop.bowl * 45, (0.5 + drop.weight * 0.7) * Math.sin(Math.PI * time) ** 2)
}

type Pose = { slope: Point; pivot: Point; needleScale: number }
let current: Pose | undefined
let frame = 0

export function tiltBoard(
  tilt: Tilt,
  pivot: Point,
  partial: boolean,
  duration: number,
  drop?: Drop,
) {
  cancelAnimationFrame(frame)
  const field = document.querySelector<HTMLElement>('#field')!
  const shade = field.querySelector<HTMLElement>('#light')!
  const gimbal = field.querySelector('#gimbal')!
  const needle = field.querySelector('#needle')!
  const width = field.clientWidth
  field.style.setProperty('--unit', `${width / 640}px`)
  const slope = lean(tilt, partial)
  const length = partial ? 82 : Math.min(166, 25 + tilt.magnitude * 11.2)
  const needleScale = length / Math.max(4, Math.hypot(slope.x, slope.y))
  const goal = { slope, pivot, needleScale }
  const from = current ?? goal
  const start = performance.now()

  function draw(now: number) {
    const f = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1
    const smooth = f * f * (3 - 2 * f)
    // Interpolate both axes, never compass angles. On a reversal the plate
    // and the needle pass through level together, without spinning the dial.
    const balance = mix(from.slope, slope, settle(f))
    const hub = mix(from.pivot, pivot, smooth)
    const gain = from.needleScale + (needleScale - from.needleScale) * smooth
    const kick = drop && impact(drop, f)
    const x = balance.x + (kick?.x ?? 0)
    const y = balance.y + (kick?.y ?? 0)
    const angle = Math.min(maxAngle + 2, Math.hypot(x, y))
    // The axis is perpendicular to downhill. Positive CSS z points toward
    // the viewer, so the low edge rotates away around the current pivot.
    field.style.transformOrigin = `${50 + hub.x / 6.4}% ${50 + hub.y / 6.4}%`
    field.style.transform = angle
      ? `perspective(${width * 2.6}px) rotate3d(${-y},${x},0,${angle}deg)`
      : 'none'
    shade.style.transform = `rotate(${Math.atan2(-x, y)}rad)`
    shade.style.opacity = String(angle / maxAngle)
    if (!current || current.pivot.x !== hub.x || current.pivot.y !== hub.y) {
      gimbal.setAttribute('transform', `translate(${xy(hub)})`)
    }
    if (
      !current ||
      current.slope.x !== balance.x ||
      current.slope.y !== balance.y ||
      current.needleScale !== gain
    ) {
      const n = Math.min(170, Math.hypot(balance.x, balance.y) * gain)
      const neck = Math.max(0, n - 19)
      const bearing = (Math.atan2(balance.x, -balance.y) * 180) / Math.PI
      needle.setAttribute('transform', `rotate(${bearing})`)
      needle.setAttribute('d', `M-6 0L-3 -${neck}H-10L0 -${n}L10 -${neck}H3L6 0Z`)
    }
    current = { slope: balance, pivot: hub, needleScale: gain }
    if (f < 1) frame = requestAnimationFrame(draw)
  }
  draw(start)
}
