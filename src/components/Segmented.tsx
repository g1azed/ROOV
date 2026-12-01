interface Item<K> {
  key: K;
  label: string;
}

interface Props<K> {
  items: Item<K>[];
  value: K;
  onChange(k: K): void;
}

/** 세그먼트 토글 (동 선택, 시간대 등) */
export function Segmented<K extends string | number>({ items, value, onChange }: Props<K>) {
  return (
    <div className="seg">
      {items.map((it) => (
        <button key={it.key} aria-pressed={it.key === value} onClick={() => onChange(it.key)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}
