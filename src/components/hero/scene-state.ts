import { useSyncExternalStore } from 'react'
import type { SceneState } from './particles'

// Состояние сцены частиц для секций главной. Его же пишет атрибут data-scene-state на .scene.
// Якоря задаются атрибутом на секциях: data-scene-anchor="about" (облако), "works" (гаснет), "order" (снова DEPLOY,
// цель — [data-cta-word] внутри блока заказа). "services" облако не меняет, атрибут на нём не нужен.
export type SceneAnchor = 'about' | 'works' | 'order'
export const sceneAnchor = (name: SceneAnchor) => ({ 'data-scene-anchor': name })

let current: SceneState = 'hero'
const subs = new Set<() => void>()

export function setSceneState(s: SceneState) {
  if (s === current) return
  current = s
  subs.forEach((f) => f())
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}

export function useHeroScene(): SceneState {
  return useSyncExternalStore(subscribe, () => current, () => 'hero')
}
