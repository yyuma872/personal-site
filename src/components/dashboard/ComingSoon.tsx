// Заглушка раздела, которого ещё нет (появится в следующих задачах этапа).
export function ComingSoon({ title, hl, note }: { title: string; hl: string; note: string }) {
  return (
    <section className="soon">
      <p className="label">Скоро</p>
      <h1 className="page-title">
        {title} <em className="hl">{hl}</em>
      </h1>
      <p className="page-sub">{note}</p>
    </section>
  )
}
