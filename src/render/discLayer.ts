// Player-face disc sprites. The computer's discs on the dials and in its chutes are
// never drawn (spec 6.2); its tray is shown by a separate HUD panel later.
import { Container, Sprite } from 'pixi.js'
import type { Renderer } from 'pixi.js'
import { BOARD } from '../engine'
import type { ChuteId, DialId, GameState, Geometry } from '../engine'
import { chutePoint, slotPoint, trayPoint } from './layout'
import { makeDiscTexture } from './textures'

export interface DiscLayer {
  container: Container
  /** Move one disc sprite to a board point (creating it on first use). */
  place(id: string, x: number, y: number, angle?: number): void
  /** Put every player disc exactly at its engine location. */
  sync(s: GameState): void
}

const CHUTES: readonly ChuteId[] = ['left', 'right']
const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]

export function createDiscLayer(renderer: Renderer, geo: Geometry = BOARD): DiscLayer {
  const container = new Container()
  const sprites = new Map<string, Sprite>()
  let discs: GameState['discs'] = {}

  const spriteFor = (id: string): Sprite => {
    let sp = sprites.get(id)
    if (!sp) {
      const disc = discs[id]
      if (!disc) throw new Error(`unknown disc ${id}`)
      if (disc.owner !== 'player') throw new Error(`disc ${id} is not on the player face`)
      sp = new Sprite(makeDiscTexture(renderer, disc.colour, disc.n))
      sp.anchor.set(0.5)
      sprites.set(id, sp)
      container.addChild(sp)
    }
    return sp
  }

  const place = (id: string, x: number, y: number, angle = 0): void => {
    const sp = spriteFor(id)
    sp.position.set(x, y)
    sp.angle = angle
  }

  return {
    container,
    place,
    sync(s) {
      discs = s.discs
      for (const chute of CHUTES) {
        s.chutes.player[chute].forEach((id, i) => {
          const p = chutePoint('player', chute, i, geo)
          place(id, p.x, p.y)
        })
      }
      for (const d of DIALS) {
        s.faces.player[d].forEach((id, slot) => {
          if (id === null) return
          const p = slotPoint(s, 'player', d, slot, geo)
          place(id, p.x, p.y, s.rotation[d])
        })
      }
      const total = Object.values(s.discs).filter((d) => d.owner === 'player').length
      s.trays.player.forEach((id, i) => {
        const p = trayPoint(i, total, geo)
        place(id, p.x, p.y)
      })
    },
  }
}
