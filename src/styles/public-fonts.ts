import { Geologica, Roboto_Flex } from 'next/font/google'

// Шрифты публичной части (design/mockups/16-site.html). Кабинет и Mini App их не грузят.
export const geologica = Geologica({ subsets: ['latin', 'cyrillic'], variable: '--font-geologica', display: 'swap' })
// Roboto Flex только в надписи DEPLOY: ей нужна ось ширины.
export const robotoFlex = Roboto_Flex({ subsets: ['latin'], axes: ['opsz', 'wdth'], variable: '--font-roboto-flex', display: 'swap' })
