/** Сколько человек ждут уточнения условий, и отбор только их; без них блока нет. */
export function IssuesFilter({
  people,
  checked,
  onChange,
}: {
  people: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  if (people === 0 && !checked) return null;
  return (
    <div className="hint is-warning notice-line">
      <span>Нужно уточнить условия оплаты: {people} чел.</span>
      <label className="check-line">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        Только «Требует уточнения»
      </label>
    </div>
  );
}
