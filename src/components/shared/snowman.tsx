import { useEffect, useRef, type ReactNode } from 'react'
import {
  PARTS,
  SNOWBALL,
  SNOWBALL_VIEW_BOX,
  VIEW_BOX,
  type PartName,
} from './snowman-paths'
import { PIVOTS, runShow, type Drop, type Pose, type Rig } from './snowman-show'

/*
 * A leg dangles from the top of the screen, in its own SVG pinned there so
 * mobile toolbars collapsing do not move it. Clicking it drops the snowman in
 * piece by piece; it looks around, waves, and a snowball knocks it apart.
 * The choreography lives in snowman-show.ts; this file only draws the rig.
 *
 * [data-drop] groups carry the falls and the knock-off, spinning around their
 * own centre. [data-pose] groups carry joint motion around PIVOTS (viewBox
 * units, derived from the art).
 */
const pivot = (pose: Pose) =>
  `.snowman [data-pose="${pose}"] { transform-origin: ${PIVOTS[pose][0]}px ${PIVOTS[pose][1]}px; }`

const CSS = `
.snowman {
  position: fixed;
  right: 16px;
  bottom: 0;
  z-index: 40;
  height: clamp(160px, 30vh, 260px);
  aspect-ratio: ${VIEW_BOX.split(' ')[2]} / ${VIEW_BOX.split(' ')[3]};
  pointer-events: none;
}
.snowman svg { display: block; width: 100%; height: 100%; overflow: visible; }
.snowman [data-drop] { visibility: hidden; transform-box: fill-box; transform-origin: center; }
.snowman-peek { top: 0; bottom: auto; visibility: hidden; }
.snowman-peek [data-peek] { pointer-events: visiblePainted; cursor: pointer; touch-action: manipulation; }
.snowman [data-pose] { transform-box: view-box; }
.snowman [data-eye] { transform-box: fill-box; transform-origin: center; }
${(Object.keys(PIVOTS) as Pose[]).map(pivot).join('\n')}
.snowman-ball {
  position: fixed;
  left: 0;
  bottom: 0;
  z-index: 41;
  visibility: hidden;
  pointer-events: none;
}
.snowman-ball svg { display: block; width: 100%; height: 100%; }
`

function Part({ name }: { name: PartName }) {
  return PARTS[name].map(([d, fill]) => <path key={d} d={d} fill={fill} />)
}

function DropGroup({ name, children }: { name: Drop; children: ReactNode }) {
  return <g data-drop={name}>{children}</g>
}

function Eye({ side }: { side: 'left' | 'right' }) {
  return (
    <g data-eye="">
      <Part name={`eye-body-${side}`} />
      <g data-pupil="">
        <Part name={`eye-pupil-${side}`} />
      </g>
    </g>
  )
}

export function Snowman() {
  const svgRef = useRef<SVGSVGElement>(null)
  const peekRef = useRef<HTMLDivElement>(null)
  const ballRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    const ball = ballRef.current
    const peek = peekRef.current
    const peekLeg = peek?.querySelector<SVGGElement>('[data-peek]')
    if (!svg || !ball || !peek || !peekLeg) return

    const all = (sel: string) => [
      ...svg.querySelectorAll<SVGGElement>(sel),
      ...peek.querySelectorAll<SVGGElement>(sel),
    ]
    const byAttr = <K extends string>(attr: string) =>
      Object.fromEntries(
        all(`[${attr}]`).map((el) => [el.getAttribute(attr), el])
      ) as Record<K, SVGGElement>

    const rig: Rig = {
      svg,
      ball,
      peek,
      peekLeg,
      drops: byAttr<Drop>('data-drop'),
      poses: byAttr<Pose>('data-pose'),
      eyes: all('[data-eye]'),
      pupils: all('[data-pupil]'),
      brows: all('[data-brow]'),
    }

    const controller = new AbortController()
    void runShow(rig, controller.signal)
    return () => controller.abort()
  }, [])

  return (
    <>
      <style>{CSS}</style>
      <div aria-hidden="true" className="snowman">
        <svg ref={svgRef} viewBox={VIEW_BOX}>
          <DropGroup name="leg-right">
            <Part name="leg-right" />
          </DropGroup>
          <DropGroup name="leg-left">
            <g data-pose="leg-drop">
              <Part name="leg-left" />
            </g>
          </DropGroup>
          <DropGroup name="arm-right">
            <g data-pose="arm-right">
              <Part name="arm-right" />
            </g>
          </DropGroup>
          <DropGroup name="arm-left">
            <g data-pose="arm-left">
              <Part name="arm-left" />
            </g>
          </DropGroup>
          <DropGroup name="body-bottom">
            <Part name="body-bottom" />
          </DropGroup>
          <DropGroup name="body-top">
            <Part name="body-top" />
          </DropGroup>
          <DropGroup name="button-top">
            <Part name="button-top" />
          </DropGroup>
          <DropGroup name="button-middle">
            <Part name="button-middle" />
          </DropGroup>
          <DropGroup name="button-bottom">
            <Part name="button-bottom" />
          </DropGroup>
          <g data-pose="head">
            <DropGroup name="head">
              <Part name="head-body" />
              <Part name="mouth" />
              <Eye side="right" />
              <Eye side="left" />
              <Part name="nose" />
            </DropGroup>
            <DropGroup name="hair">
              <Part name="hair" />
            </DropGroup>
            <DropGroup name="brow-left">
              <g data-brow="">
                <Part name="brow-left" />
              </g>
            </DropGroup>
            <DropGroup name="brow-right">
              <g data-brow="">
                <Part name="brow-right" />
              </g>
            </DropGroup>
          </g>
        </svg>
      </div>
      <div ref={peekRef} aria-hidden="true" className="snowman snowman-peek">
        <svg viewBox={VIEW_BOX}>
          <g data-peek="">
            <g data-pose="leg">
              <Part name="leg-left" />
            </g>
          </g>
        </svg>
      </div>
      <div ref={ballRef} aria-hidden="true" className="snowman-ball">
        <svg viewBox={SNOWBALL_VIEW_BOX}>
          {SNOWBALL.map(([d, fill]) => (
            <path key={d} d={d} fill={fill} />
          ))}
        </svg>
      </div>
    </>
  )
}
