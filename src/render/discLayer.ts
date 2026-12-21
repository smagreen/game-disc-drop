// Player-face disc sprites. The computer's discs on the dials and in its chutes are
// never drawn (spec 6.2); its tray is shown by a separate HUD panel later.
// Each disc is its acrylic token over an additive glow sprite (its bloom).
import { Container, Sprite } from 'pixi.js'
import type { Renderer } from 'pixi.js'
import { BOARD } from '../engine'
import type { ChuteId, DialId, GameState, Geometry } from '../engine'
import { makeGlowTexture } from './effects'
import { chutePoint, DISC_R, slotPoint, trayPoint } from './layout'
import { makeDiscTexture, PALETTE } from './textures'

export interface DiscLayer {
  container: Container
  /** Move one disc sprite to a board point (creating it on first use). */
  place(id: string, x: number, y: number, angle?: number): void
  /** The animator owns this disc's position until `release`; `sync` leaves it alone. */
  setAnimating(id: string, x: number, y: number, angle?: number): void
  release(id: string): void
  /**
   * Put every player disc that is not animating exactly at its engine location,
   * and hide any sprite whose disc is not at a player location.
   */
  sync(s: GameState): void
}

export interface DiscLayerView extends DiscLayer {
  /** Bloom strength in (0, 1] (the glow pulse). */
  setGlow(level: number): void
}

const CHUTES: readonly ChuteId[] = ['left', 'right']
const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const GLOW_ALPHA = 0.35
/** The glow sprite's diameter relative to the puck's. */
const GLOW_SCALE = 2.4

export function createDiscLayer(renderer: Renderer, geo: Geometry = BOARD): DiscLayerView {
  const container = new Container()
  const glows = new Container()
  glows.blendMode = 'add'
  const tokens = new Container()
  container.addChild(glows, tokens)
  const sprites = new Map<string, { token: Sprite; glow: Sprite }>()
  const animating = new Set<string>()
  let discs: GameState['discs'] = {}
  let glowLevel = 1

  const spriteFor = (id: string): { token: Sprite; glow: Sprite } => {
    let sp = sprites.get(id)
    if (!sp) {
      const disc = discs[id]
      if (!disc) throw new Error(`unknown disc ${id}`)
      if (disc.owner !== 'player') throw new Error(`disc ${id} is not on the player face`)
      const token = new Sprite(makeDiscTexture(renderer, disc.colour, disc.n))
      token.anchor.set(0.5)
      const glow = new Sprite(makeGlowTexture(renderer))
      glow.anchor.set(0.5)
      glow.tint = PALETTE[disc.colour].glow
      glow.width = glow.height = DISC_R * 2 * GLOW_SCALE
      glow.alpha = GLOW_ALPHA * glowLevel
      sp = { token, glow }
      sprites.set(id, sp)
      tokens.addChild(token)
      glows.addChild(glow)
    }
    return sp
  }

  const place = (id: string, x: number, y: number, angle = 0): void => {
    const { token, glow } = spriteFor(id)
    token.position.set(x, y)
    token.angle = angle
    glow.position.set(x, y)
    token.visible = glow.visible = true
  }

  return {
    container,
    place,
    setAnimating(id, x, y, angle = 0) {
      animating.add(id)
      place(id, x, y, angle)
    },
    release(id) {
      animating.delete(id)
    },
    setGlow(level) {
      glowLevel = level
      for (const { glow } of sprites.values()) glow.alpha = GLOW_ALPHA * level
    },
    sync(s) {
      discs = s.discs
      const seen = new Set<string>(animating)
      const put = (id: string, x: number, y: number, angle = 0): void => {
        seen.add(id)
        if (!animating.has(id)) place(id, x, y, angle)
      }
      for (const chute of CHUTES) {
        s.chutes.player[chute].forEach((id, i) => {
          const p = chutePoint('player', chute, i, geo)
          put(id, p.x, p.y)
        })
      }
      for (const d of DIALS) {
        s.faces.player[d].forEach((id, slot) => {
          if (id === null) return
          const p = slotPoint(s, 'player', d, slot, geo)
          put(id, p.x, p.y, s.rotation[d])
        })
      }
      const total = Object.values(s.discs).filter((d) => d.owner === 'player').length
      s.trays.player.forEach((id, i) => {
        const p = trayPoint(i, total, geo)
        put(id, p.x, p.y)
      })
      for (const [id, sp] of sprites) {
        if (!seen.has(id)) sp.token.visible = sp.glow.visible = false
      }
    },
  }
}
