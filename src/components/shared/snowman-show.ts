import { BOXES, SNOWBALL_VIEW_BOX, type PartName } from './snowman-paths'

export type Drop =
  | 'leg-left'
  | 'leg-right'
  | 'body-bottom'
  | 'body-top'
  | 'arm-left'
  | 'arm-right'
  | 'button-top'
  | 'button-middle'
  | 'button-bottom'
  | 'head'
  | 'brow-left'
  | 'brow-right'
  | 'hair'

export type Pose = 'leg' | 'leg-drop' | 'arm-left' | 'arm-right' | 'head'

export type Rig = {
  svg: SVGSVGElement
  ball: HTMLElement
  peek: HTMLElement
  peekLeg: SVGGElement
  drops: Record<Drop, SVGGElement>
  poses: Record<Pose, SVGGElement>
  eyes: SVGGElement[]
  pupils: SVGGElement[]
  brows: SVGGElement[]
}

const GRAVITY = 'cubic-bezier(0.55, 0, 0.9, 0.45)'
/** Gravity that is already moving: for the leg letting go, seen from the start. */
const LET_GO = 'cubic-bezier(0.3, 0.3, 0.75, 0.6)'
const LAUNCH = 'cubic-bezier(0.2, 0.6, 0.4, 1)'
const PEEK = 0.65
const ARM_REST = 30
const RESPAWN_MS = 6000
const [, , BALL_W, BALL_H] = SNOWBALL_VIEW_BOX.split(' ').map(Number)

const center = (name: PartName) => {
  const [x0, , x1] = BOXES[name]
  return (x0 + x1) / 2
}
const middle = (name: PartName) => {
  const [, y0, , y1] = BOXES[name]
  return (y0 + y1) / 2
}

/**
 * The peeking leg lives in its own SVG pinned to the top of the screen, so it
 * stays put when mobile toolbars resize the viewport. This shifts the leg up
 * until only its lower PEEK share shows below the top edge.
 */
export const PEEK_Y = (() => {
  const [, y0, , y1] = BOXES['leg-left']
  return (y1 - y0) * PEEK - y1
})()

export const PIVOTS: Record<Pose, [number, number]> = {
  leg: [center('leg-left'), BOXES['leg-left'][1]],
  'leg-drop': [center('leg-left'), BOXES['leg-left'][1]],
  'arm-left': [BOXES['arm-left'][2] - 10, middle('arm-left')],
  'arm-right': [BOXES['arm-right'][0] + 10, middle('arm-right')],
  head: [center('head-body'), BOXES['head-body'][3]],
}

const DROP_BOX: Record<Drop, PartName> = {
  'leg-left': 'leg-left',
  'leg-right': 'leg-right',
  'body-bottom': 'body-bottom',
  'body-top': 'body-top',
  'arm-left': 'arm-left',
  'arm-right': 'arm-right',
  'button-top': 'button-top',
  'button-middle': 'button-middle',
  'button-bottom': 'button-bottom',
  head: 'head-body',
  'brow-left': 'brow-left',
  'brow-right': 'brow-right',
  hair: 'hair',
}

/** [delay ms, dx, peak, spin deg], dx and peak in viewBox units. */
const KNOCK: Record<Drop, [number, number, number, number]> = {
  'leg-left': [0, 520, -160, 540],
  'leg-right': [20, 640, -110, 420],
  'body-bottom': [0, 600, -300, 300],
  'button-bottom': [10, 760, -240, 620],
  'button-middle': [30, 420, -380, -540],
  'body-top': [70, 460, -460, -260],
  'button-top': [80, 300, -560, 700],
  'arm-left': [80, 380, -620, 900],
  'arm-right': [90, 700, -420, -720],
  head: [130, 260, -700, 380],
  'brow-left': [150, 140, -820, -600],
  'brow-right': [160, 520, -760, 640],
  hair: [180, 60, -940, 480],
}

type Metrics = { s: number; top: number; left: number; vw: number; vh: number }

function measure(svg: SVGSVGElement): Metrics {
  const r = svg.getBoundingClientRect()
  return {
    s: r.height / svg.viewBox.baseVal.height,
    top: r.top,
    left: r.left,
    vw: window.innerWidth,
    vh: window.innerHeight,
  }
}

const translateY = (y: number) => `translateY(${y}px)`
const rotate = (deg: number) => `rotate(${deg}deg)`

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(signal.reason)
      },
      { once: true }
    )
  })
}

function nextTap(el: Element, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      el.removeEventListener('pointerdown', done)
      resolve()
    }
    el.addEventListener('pointerdown', done)
    signal.addEventListener(
      'abort',
      () => {
        el.removeEventListener('pointerdown', done)
        reject(signal.reason)
      },
      { once: true }
    )
  })
}

function every(rig: Rig): Element[] {
  return [
    ...Object.values(rig.drops),
    ...Object.values(rig.poses),
    ...rig.eyes,
    ...rig.pupils,
    ...rig.brows,
    rig.ball,
    rig.peek,
    rig.peekLeg,
  ]
}

export function resetShow(rig: Rig) {
  for (const el of every(rig)) {
    for (const a of el.getAnimations()) a.cancel()
    ;(el as HTMLElement).style.removeProperty('visibility')
  }
}

const show = (el: Element) =>
  (el as HTMLElement).style.setProperty('visibility', 'visible')

function hang(rig: Rig) {
  show(rig.peek)
  rig.peekLeg.animate(
    [
      { transform: translateY(PEEK_Y - 120) },
      { transform: translateY(PEEK_Y) },
    ],
    { duration: 700, easing: 'ease-out', fill: 'forwards' }
  )
  rig.poses.leg.animate(
    [
      { transform: 'none', offset: 0 },
      { transform: 'none', offset: 0.55 },
      { transform: 'translateY(-10px) rotate(-9deg)', offset: 0.6 },
      { transform: 'translateY(2px) rotate(7deg)', offset: 0.66 },
      { transform: 'translateY(-14px) rotate(-12deg)', offset: 0.72 },
      { transform: 'rotate(4deg)', offset: 0.8 },
      { transform: 'translateY(-6px) rotate(-5deg)', offset: 0.86 },
      { transform: 'none', offset: 0.94 },
      { transform: 'none', offset: 1 },
    ],
    { duration: 2600, iterations: Infinity, easing: 'ease-in-out' }
  )
}

function fall(
  el: Element,
  box: PartName,
  m: Metrics,
  from?: number,
  easing = GRAVITY
) {
  const start = from ?? -m.top / m.s - BOXES[box][3] - 20
  const duration = 380 + Math.sqrt(-start * m.s) * 18
  show(el)
  el.animate(
    [
      { transform: translateY(start), easing },
      { transform: translateY(0), offset: 0.82, easing: 'ease-out' },
      { transform: translateY(-14), offset: 0.91, easing: 'ease-in' },
      { transform: translateY(0) },
    ],
    { duration, fill: 'forwards' }
  )
  return duration * 0.82
}

function flail(arm: SVGGElement, sign: 1 | -1, landing: number) {
  const total = landing / 0.82
  const at = (t: number) => Math.min(t / total, 1)
  arm.animate(
    [
      { transform: rotate(sign * 30), offset: 0 },
      { transform: rotate(sign * 50), offset: at(landing * 0.4) },
      { transform: rotate(sign * 25), offset: at(landing * 0.7) },
      { transform: rotate(sign * 45), offset: at(landing) },
      { transform: rotate(-sign * (ARM_REST + 18)), offset: at(landing + 120) },
      { transform: rotate(-sign * (ARM_REST - 10)), offset: at(landing + 260) },
      { transform: rotate(-sign * ARM_REST), offset: 1 },
    ],
    {
      duration: Math.max(total, landing + 400),
      easing: 'ease-in-out',
      fill: 'forwards',
    }
  )
}

async function assemble(rig: Rig, signal: AbortSignal) {
  const m = measure(rig.svg)
  const { drops, poses } = rig
  const gap = (landing: number, extra = 120) => sleep(landing + extra, signal)

  const from = (rig.peek.getBoundingClientRect().top - m.top) / m.s + PEEK_Y
  const pose = getComputedStyle(poses.leg).transform
  rig.peek.style.removeProperty('visibility')
  poses.leg.getAnimations().forEach((a) => a.cancel())
  poses['leg-drop'].animate([{ transform: pose }, { transform: 'none' }], {
    duration: 350,
    easing: 'ease-out',
  })
  await gap(fall(drops['leg-left'], 'leg-left', m, from, LET_GO))
  await gap(fall(drops['leg-right'], 'leg-right', m))
  await gap(fall(drops['body-bottom'], 'body-bottom', m))

  const torso = fall(drops['body-top'], 'body-top', m)
  fall(drops['arm-left'], 'body-top', m)
  fall(drops['arm-right'], 'body-top', m)
  flail(poses['arm-left'], 1, torso)
  flail(poses['arm-right'], -1, torso)
  await gap(torso, 260)

  for (const b of ['button-top', 'button-middle', 'button-bottom'] as const)
    await gap(fall(drops[b], b, m), -80)
  await sleep(200, signal)

  await gap(fall(drops.head, 'head-body', m), 200)
  fall(drops['brow-left'], 'brow-left', m)
  await sleep(90, signal)
  await gap(fall(drops['brow-right'], 'brow-right', m), 200)
  await gap(fall(drops.hair, 'hair', m), 500)
}

async function lookAround(rig: Rig, signal: AbortSignal) {
  const opts = { duration: 2500, easing: 'ease-in-out' }
  rig.poses.head.animate(
    [
      { transform: 'none' },
      { transform: rotate(-4), offset: 0.15 },
      { transform: rotate(-4), offset: 0.35 },
      { transform: rotate(4), offset: 0.5 },
      { transform: rotate(4), offset: 0.68 },
      { transform: 'none' },
    ],
    opts
  )
  for (const p of rig.pupils)
    p.animate(
      [
        { transform: 'none' },
        { transform: 'translate(-11px, 2px)', offset: 0.15 },
        { transform: 'translate(-11px, 2px)', offset: 0.35 },
        { transform: 'translate(11px, 2px)', offset: 0.5 },
        { transform: 'translate(11px, 2px)', offset: 0.68 },
        { transform: 'translate(0, -8px)', offset: 0.8 },
        { transform: 'translate(0, -8px)', offset: 0.9 },
        { transform: 'none' },
      ],
      opts
    )
  for (const b of rig.brows)
    b.animate(
      [
        { transform: 'none', offset: 0 },
        { transform: 'none', offset: 0.7 },
        { transform: translateY(-10), offset: 0.8 },
        { transform: translateY(-10), offset: 0.9 },
        { transform: 'none', offset: 1 },
      ],
      opts
    )
  await sleep(1400, signal)
  for (const e of rig.eyes)
    e.animate([{}, { transform: 'scaleY(0.1)' }, {}], {
      duration: 220,
      easing: 'ease-in-out',
    })
  await sleep(1300, signal)
}

async function waveAndKnock(rig: Rig, signal: AbortSignal) {
  const m = measure(rig.svg)
  const arm = rig.poses['arm-right']

  await arm.animate(
    [{ transform: rotate(ARM_REST) }, { transform: rotate(-60) }],
    {
      duration: 350,
      easing: 'ease-out',
      fill: 'forwards',
    }
  ).finished
  arm.animate([{ transform: rotate(-60) }, { transform: rotate(-25) }], {
    duration: 280,
    iterations: Infinity,
    direction: 'alternate',
    easing: 'ease-in-out',
  })

  await sleep(500, signal)

  const height = rig.svg.getBoundingClientRect().height * 1.2
  const width = (height * BALL_W) / BALL_H
  const start = -width - 20
  const end = m.vw + 20
  const speed = Math.max(0.4, m.vw / 3500)
  const duration = (end - start) / speed
  const contactX = m.left + BOXES['body-bottom'][0] * m.s - width * 0.92
  const spin = (((end - start) / (height / 2)) * 180) / Math.PI

  const { ball } = rig
  ball.style.width = `${width}px`
  ball.style.height = `${height}px`
  show(ball)
  const roll = ball.animate(
    [
      { transform: `translateX(${start}px) rotate(0deg)` },
      { transform: `translateX(${end}px) rotate(${spin}deg)` },
    ],
    { duration, fill: 'forwards' }
  )

  await sleep((contactX - start) / speed, signal)

  const fallY = (m.vh - m.top) / m.s + 60
  for (const [name, [delay, dx, peak, turn]] of Object.entries(KNOCK) as [
    Drop,
    (typeof KNOCK)[Drop],
  ][]) {
    const y = fallY - BOXES[DROP_BOX[name]][1]
    rig.drops[name].animate(
      [
        { transform: 'translate(0px, 0px) rotate(0deg)', easing: LAUNCH },
        {
          transform: `translate(${dx * 0.35}px, ${peak}px) rotate(${turn * 0.35}deg)`,
          offset: 0.3,
          easing: GRAVITY,
        },
        { transform: `translate(${dx}px, ${y}px) rotate(${turn}deg)` },
      ],
      {
        duration: 1300 + (y - peak) * 0.4,
        delay,
        fill: 'forwards',
      }
    )
  }

  await roll.finished
}

/** Hangs the leg, then loops the show until the signal aborts. */
export async function runShow(rig: Rig, signal: AbortSignal) {
  try {
    await sleep(1500, signal)
    for (;;) {
      hang(rig)
      await nextTap(rig.peekLeg, signal)
      await assemble(rig, signal)
      await lookAround(rig, signal)
      await waveAndKnock(rig, signal)
      await sleep(RESPAWN_MS, signal)
      resetShow(rig)
    }
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {
    resetShow(rig)
  }
}
