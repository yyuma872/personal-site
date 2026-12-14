import { requireOwnerPage } from '@/server/guard'
import { SignOutButton } from '@/components/dashboard/SignOutButton'

// Заготовка главной кабинета: виджеты и AppShell добавит задача 4. Охрана — уже здесь.
export default async function DashboardPage() {
  const session = await requireOwnerPage()
  return (
    <main className="wrap dash-stub" data-dashboard="">
      <p className="label">Кабинет</p>
      <h1 className="page-title">
        Добро <em className="hl">пожаловать</em>
      </h1>
      <p className="small">{session.user.email}</p>
      <SignOutButton />
    </main>
  )
}
