// 지역(행정구역) → 단지 선택 데이터.
// 경계는 public/data/regions/*.geojson 에서 불러온다. 다른 출처(브이월드·SGIS 등)로 바꿀 때는
// 같은 properties 모양(RegionProps)을 맞춘 GeoJSON을 내놓거나 loadRegions만 교체하면 된다.

export type RegionLevel = 'sido' | 'sigungu' | 'dong';

export interface RegionProps {
  /** 행정표준코드 (예: 송파구 11710) */
  id: string;
  name: string;
  nameEn?: string;
  level: RegionLevel;
  /** 상위 지역 id (서울 = 'seoul') */
  parent?: string;
  osmRelation?: number;
  /** 이 지역에서 고를 수 있는 단지 id (COMPLEXES 키) */
  complexes: string[];
}

export interface Region extends RegionProps {
  feature: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, RegionProps>;
}

export interface Complex {
  id: string;
  name: string;
  /** 가상 단지 여부. 실제 단지로 바뀌면 false + 위치·세대 데이터가 붙는다 */
  virtual: boolean;
  summary: string;
}

/** 단지 목록. 지금은 엔진(config.ts)의 가상 단지 하나뿐 */
export const COMPLEXES: Record<string, Complex> = {
  solmaru: {
    id: 'solmaru',
    name: '솔마루 리버파크',
    virtual: true,
    summary: '가상 단지 · 3개 동 · 지상 25층',
  },
};

export const REGION_SOURCES = ['data/regions/seoul-gu.geojson'];

export async function loadRegions(): Promise<{ regions: Region[]; attribution: string[] }> {
  const base = import.meta.env.BASE_URL;
  const cols = await Promise.all(
    REGION_SOURCES.map(async (src) => {
      const res = await fetch(base + src);
      if (!res.ok) throw new Error(`${src}: ${res.status}`);
      return (await res.json()) as GeoJSON.FeatureCollection<
        GeoJSON.Polygon | GeoJSON.MultiPolygon,
        RegionProps
      > & { attribution?: string };
    }),
  );
  return {
    regions: cols.flatMap((c) => c.features.map((feature) => ({ ...feature.properties, feature }))),
    attribution: cols.map((c) => c.attribution).filter((a): a is string => !!a),
  };
}
