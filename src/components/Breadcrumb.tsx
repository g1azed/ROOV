import type { ComplexEntry } from '../data/complexes';
import { go, href, type Route } from '../router';

/** 상단 경로: 서울 › 송파구 › 단지 › 동 › 호. 마지막(현재) 단계 말고는 눌러서 이동 */
export function Breadcrumb({ route, entry }: { route: Route; entry?: ComplexEntry }) {
  const steps: { label: string; to: Route }[] = [{ label: '서울', to: {} }];
  if (route.region) steps.push({ label: '송파구', to: { region: 'songpa' } });
  if (entry) steps.push({ label: entry.name, to: { region: 'songpa', complex: entry.id } });
  if (entry && route.dong) steps.push({ label: `${route.dong}동`, to: { region: 'songpa', complex: entry.id, dong: route.dong } });
  if (entry && route.dong && route.ho)
    steps.push({ label: `${route.ho}호`, to: { region: 'songpa', complex: entry.id, dong: route.dong, ho: route.ho } });

  return (
    <nav className="crumb" aria-label="현재 위치">
      <ol>
        {steps.map((s, i) => {
          const last = i === steps.length - 1 && !route.inside;
          return (
            <li key={i}>
              {last ? (
                <span aria-current="page">{s.label}</span>
              ) : (
                <a
                  href={href(s.to)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    go(s.to);
                  }}
                >
                  {s.label}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
