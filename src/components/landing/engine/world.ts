// Общее состояние кадра: его пишут одни части движка и читают другие.
export type World = {
  calm: boolean // prefers-reduced-motion
  // Только мышь: на касании частицы иначе «зависали» у пальца. force плавно растёт и гаснет.
  pointer: { x: number; y: number; on: 0 | 1; force: number }
  progress: number // ход сцены: 0 — DEPLOY, 1 — сайты, 2 — боты, 3.12 — конец
  pan: number // 0..1: уход «Ботов» влево, приход «Mini Apps» справа
  flood: number // радиус рассвета в пикселях
}
