// Проверки 00-style: стайл-тайл дизайн-системы.
import { themeTests } from './_theme.mjs';

export const required = [
  '[data-skeleton-demo]',
  'nav[data-menu-capsule]',
  '[data-palette]',
  // Палитра показана для обеих тем.
  '[data-palette] [data-palette-theme="dark"]',
  '[data-palette] [data-palette-theme="light"]',
  'html[data-theme]',
];

export async function test(page, ctx) {
  if (ctx.reduced) return [];
  return themeTests(page, ctx);
}
