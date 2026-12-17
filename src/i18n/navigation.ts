import { createNavigation } from 'next-intl/navigation'
import { routing } from './routing'

// Ссылки и переходы с префиксом локали: Link href="/portfolio" даёт /ru/portfolio.
export const { Link, usePathname, useRouter } = createNavigation(routing)
