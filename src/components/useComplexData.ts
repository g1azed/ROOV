import { useEffect, useState } from 'react';
import { loadComplex, type ComplexData, type ComplexEntry } from '../data/complexes';

/** 실제 단지 데이터 (public/data/complexes/<id>.json). 데모·없음이면 data도 null */
export function useComplexData(entry: ComplexEntry | undefined) {
  const [state, setState] = useState<{ id: string; data: ComplexData | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!entry || entry.kind !== 'real') return;
    let alive = true;
    loadComplex(entry)
      .then((d) => alive && setState({ id: entry.id, data: d, error: null }))
      .catch((e: Error) => alive && setState({ id: entry.id, data: null, error: e.message }));
    return () => {
      alive = false;
    };
  }, [entry]);
  // 단지가 바뀐 직후엔 이전 단지 데이터를 돌려주지 않는다
  const s = entry && state?.id === entry.id ? state : null;
  return { data: s?.data ?? null, error: s?.error ?? null };
}

export const dongById = (data: ComplexData, dong: string | undefined) =>
  dong ? data.dongs.find((d) => d.id === `${dong}동`) : undefined;
