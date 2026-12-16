import { useEffect, useRef, useState } from 'react';
import { COMPLEXES, REGION, type ComplexEntry } from '../data/complexes';
import { back, navigate } from '../router';

interface Props {
  /** 아파트 선택 창(/seoul/songpa)이 열려 있는지 */
  picking: boolean;
}

/** 아파트를 고르면 3D 뷰어로 들어간다 */
const pickComplex = (id: string) => navigate({ page: 'complex', id });

const VIDEO = `${import.meta.env.BASE_URL}roov-sun-timelapse.mp4`;

const FEATURES = [
  { t: '창밖 조망', d: '동·층·향마다 창밖이 어떻게 보이는지 시간대별로 확인합니다.' },
  { t: '실내 크기', d: '평면 타입별 방 크기와 동선을 1인칭으로 걸어 다니며 봅니다.' },
  { t: '모델하우스 인테리어', d: '빈 집과 가구가 놓인 집을 오가며 생활 모습을 그려 봅니다.' },
];

export function Landing({ picking }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  // 헤더 배경: 맨 위에선 투명, 조금이라도 내리면 색을 채운다
  useEffect(() => {
    const el = scrollRef.current!;
    const onScroll = () => setScrolled(el.scrollTop > 8);
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [picking]);

  const open = () => navigate({ page: 'region' });
  const close = () => back({ page: 'home' });

  return (
    <div className="landing" ref={scrollRef}>
      <header className={`lHead${scrolled ? ' solid' : ''}`}>
        <a className="lLogo" href="#top" onClick={(e) => { e.preventDefault(); scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); }}>
          ROOV
        </a>
        <nav className="lNav">
          <a href="#about">서비스 소개</a>
          <a href="#complexes">단지 목록</a>
          <button className="lNavCta" onClick={open}>임장 체험하기</button>
        </nav>
      </header>

      <section className="hero" id="top">
        <video className="heroVideo" src={VIDEO} autoPlay muted loop playsInline preload="auto" aria-hidden="true" />
        <div className="heroShade" />
        <div className="heroBody">
          <p className="heroEyebrow">{REGION} · 가상 임장</p>
          <h1 className="heroTitle">현장에 가기 전에,<br />창밖부터 먼저 보세요</h1>
          <p className="heroSub">동·라인·층을 고르고 세대 안으로 들어가 조망과 햇빛, 실내 크기를 확인합니다.</p>
          <button className="heroCta" onClick={open}>
            임장 체험하기 <span aria-hidden="true">→</span>
          </button>
        </div>
        <span className="heroScroll" aria-hidden="true" />
      </section>

      <section className="lSection" id="about">
        <h2>모델하우스처럼, 하지만 내가 살 그 호수로</h2>
        <div className="lFeatures">
          {FEATURES.map((f, i) => (
            <article key={f.t}>
              <span className="lNum">0{i + 1}</span>
              <h3>{f.t}</h3>
              <p>{f.d}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lSection" id="complexes">
        <h2>체험할 수 있는 단지</h2>
        <ComplexList onPick={pickComplex} />
      </section>

      <footer className="lFoot">
        <b>ROOV</b>
        <span>상업적 이용 없는 개인 프로젝트 · 창밖 풍경은 근사 풍경입니다.</span>
      </footer>

      {picking && (
        <div className="pickBack" onClick={close}>
          <div className="pick" role="dialog" aria-modal="true" aria-labelledby="pickTitle" onClick={(e) => e.stopPropagation()}>
            <div className="pickHead">
              <div>
                <h2 id="pickTitle">아파트 선택</h2>
                <p>{REGION} · {COMPLEXES.length}곳</p>
              </div>
              <button className="pickClose" aria-label="닫기" onClick={close}>×</button>
            </div>
            <ComplexList onPick={pickComplex} autoFocus />
          </div>
        </div>
      )}
    </div>
  );
}

function ComplexList({ onPick, autoFocus }: { onPick: (id: string) => void; autoFocus?: boolean }) {
  return (
    <ul className="cList">
      {COMPLEXES.map((c: ComplexEntry, i) => (
        <li key={c.id}>
          <button onClick={() => onPick(c.id)} autoFocus={autoFocus && i === 0}>
            <span className={`cBadge ${c.kind}`}>{c.kind === 'real' ? '실제 단지' : '3D 데모'}</span>
            <b>{c.name}</b>
            <span className="cAka">{c.aka}</span>
            <span className="cRegion">{c.region}</span>
            <span className="cGo" aria-hidden="true">→</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
