import * as THREE from 'three';
import { computeScores } from './analysis';
import { cvs } from './canvas';
import {
  BW, D, DONGS, EYE, FH, FL, LINES, LX, TY,
  type PlanView, type TodKey, type UnitType, type ViewScore, type ViewState, unitNo,
} from './config';
import { buildExterior, makeHighlight, type Exterior } from './exterior';
import { LAYOUTS, type Spot } from './interior/layouts';
import { buildPlanUnit, planSpots, type PlanJSON } from './interior/plan';
import { getMaterials } from './interior/materials';
import { buildUnit, disposeUnit, type UnitModel } from './interior/unit';
import { stdMats } from './materials';
import { dayOfYear, sunDate, sunPosition, sunRiseSet, sunVector, type SunPosition, type SunTime } from './solar';
import { buildSurroundings, type SiteData, type Surroundings, type UnitPlace } from './surroundings';
import { loadModels } from './models';
import { TOD, presetAt, todAt, type TodPreset } from './timeOfDay';
import { clamp, ease } from './util';

export interface HoverInfo {
  label: string;
  x: number;
  y: number;
}

export interface EngineCallbacks {
  /** 뷰 상태가 바뀔 때 (React 상태 동기화) */
  onChange(state: ViewState): void;
  /** 단지 화면에서 세대 위에 마우스가 올라갔을 때 */
  onHover(info: HoverInfo | null): void;
  /** 실제 단지 화면에서 동을 눌렀을 때 (동 번호) */
  onPickDong?(dong: string): void;
  /** 실내에서 매 프레임 시선 갱신 (평면도 시야 부채꼴). px,pz = 세대 로컬 좌표 */
  onLook(px: number, pz: number, yaw: number): void;
  /** 전환 페이드. on=true면 어두워지고 완료되면 resolve */
  fade(on: boolean): Promise<void>;
  onReady?(): void;
}

interface Tween {
  t0: number;
  ms: number;
  fn: (k: number) => void;
  done?: () => void;
}

/** 평면 외벽선(안쪽 면 기준)에서 동 바깥 면까지의 두께(m) */
const OUTER = 0.25;

const SKY_VERT = 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const SKY_FRAG = `uniform vec3 top;uniform vec3 bot;varying vec3 p;
void main(){float h=clamp(p.y*1.7+.06,0.,1.);gl_FragColor=vec4(mix(bot,top,pow(h,.65)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

export class Engine {
  readonly state: ViewState = { dong: 1, line: 0, floor: 18, mode: 'ext', tod: 'day', spot: 2, busy: false, plan: null, backdrop: 'demo', time: { day: dayOfYear(3, 20), min: 14 * 60 } };

  private R: THREE.WebGLRenderer;
  private S = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(45, 1, 0.06, 12000);
  private sky: THREE.Mesh;
  private skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8a8576, 1.4);
  private sun = new THREE.DirectionalLight(0xffffff, 7);
  private ext: Exterior;
  private hl = makeHighlight(0x1f5eff, 0.6);
  private hv = makeHighlight(0xffffff, 0.45);
  private unit: UnitModel | null = null;
  private planSpots: Spot[] | null = null;
  /** 실제 단지 근사 풍경 (처음 볼 때 만든다) */
  private site: Surroundings | null = null;
  private siteDong: string | null = null;
  private place: UnitPlace | null = null;
  private sunCache: { time: SunTime; v: SunPosition & { rise: number; set: number } } | null = null;
  private light: TodPreset = TOD.day;
  private scoreCache = new Map<string, ViewScore[]>();

  private orb = { th: 0.62, ph: 0.34, r: 250 };
  private orbT = new THREE.Vector3();
  private orbGoal = new THREE.Vector3();
  private look = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  private flying = false;
  private tweens: Tween[] = [];
  private raf = 0;
  private drag: { x: number; y: number; moved: number } | null = null;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private disposers: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private cb: EngineCallbacks) {
    loadModels(); // 실내 GLB를 단지 화면에 있는 동안 미리 받아 둔다
    const R = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFShadowMap;
    this.sun.shadow.radius = 3;
    this.R = R;

    this.S.fog = new THREE.Fog(0xffffff, 260, 1350);
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 32, 16),
      new THREE.ShaderMaterial({ uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG }),
    );
    this.sky.renderOrder = -1;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.03;
    this.S.add(this.sky, this.hemi, this.sun, this.sun.target, this.hl, this.hv);
    this.hv.visible = false;

    this.ext = buildExterior(this.S);
    getMaterials(); // 실내 재질 미리 생성 (첫 입장 지연 감소)

    this.aimOrbit();
    this.orbT.copy(this.orbGoal);
    this.applyTod();
    this.placeHighlight(this.hl, this.state.dong, this.state.line, this.state.floor);
    this.bindInput();
    this.resize();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    this.disposers.push(() => ro.disconnect());

    this.raf = requestAnimationFrame((t) => {
      this.frame(t);
      cb.onReady?.();
    });
  }

  /* ---------- 공개 API ---------- */

  get unitType(): UnitType {
    return LINES[this.state.line];
  }

  /** 라인별 층 조망 점수 (캐시) */
  scores(dong = this.state.dong, line = this.state.line): ViewScore[] {
    const key = `${dong}-${line}`;
    let s = this.scoreCache.get(key);
    if (!s) {
      this.S.updateMatrixWorld(true);
      s = computeScores(this.ext.blockers, (f) => this.unitOrigin(dong, line, f), line);
      this.scoreCache.set(key, s);
    }
    return s;
  }

  select(dong: number, line: number, floor: number) {
    // 진입·퇴장 전환 중이나 실내에선 무시: 날아간 세대와 들어간 세대가 어긋나지 않도록
    if (this.state.busy || this.state.mode !== 'ext' || this.state.backdrop !== 'demo') return;
    Object.assign(this.state, { dong, line, floor: clamp(floor, 1, FL) });
    this.aimOrbit();
    this.placeHighlight(this.hl, dong, line, this.state.floor);
    this.emit();
  }

  /** 단지 화면의 배경을 바꾼다. 실제 단지는 풍경 데이터가 있으면 근사 풍경, 없으면 빈 화면 */
  setBackdrop(b: SiteData | 'demo' | 'empty') {
    const kind = typeof b === 'string' ? b : 'site';
    if (this.state.mode !== 'ext' || this.state.busy) return;
    if (this.state.backdrop === kind && (typeof b === 'string' || this.site?.data === b)) return;
    if (typeof b !== 'string' && this.site?.data !== b) {
      if (this.site) this.dropSite(this.site);
      this.site = buildSurroundings(b);
      this.S.add(this.site.group);
    }
    this.state.backdrop = kind;
    this.sunCache = null;
    if (this.solar) this.state.tod = todAt(this.solar.altitude);
    this.siteDong = null;
    this.ext.group.visible = this.hl.visible = kind === 'demo';
    this.hv.visible = false;
    this.cb.onHover(null);
    if (this.site) this.site.group.visible = kind === 'site';
    const fog = this.S.fog as THREE.Fog;
    [fog.near, fog.far] = kind === 'site' ? [900, 7500] : [260, 1350];
    Object.assign(this.orb, kind === 'site' ? { th: 0.5, ph: 0.5, r: 430 } : { th: 0.62, ph: 0.34, r: 250 });
    this.aimOrbit();
    this.orbT.copy(this.orbGoal);
    this.applyTod();
    this.emit();
  }

  /** 실제 단지에서 고른 동·층을 강조하고 카메라를 맞춘다 */
  focusSite(dong: string | null, floor: number | null) {
    if (this.state.backdrop !== 'site' || !this.site) return;
    this.site.focus(dong, floor);
    if (this.siteDong !== dong) this.orb.r = dong ? 260 : 430;
    this.siteDong = dong;
    this.aimOrbit();
  }

  /** 실제 단지의 위도·경도와 날짜·시각으로 계산한 태양 위치. 가상 단지면 null */
  get solar(): (SunPosition & { rise: number; set: number }) | null {
    if (this.state.backdrop !== 'site' || !this.site) return null;
    const { lat, lon } = this.site.data.origin;
    const { time } = this.state;
    if (this.sunCache?.time !== time) this.sunCache = { time, v: { ...sunPosition(lat, lon, sunDate(time)), ...sunRiseSet(lat, lon, time.day) } };
    return this.sunCache.v;
  }

  /** 햇빛 날짜·시각 바꾸기 (실제 단지) */
  setTime(t: Partial<SunTime>) {
    this.state.time = { ...this.state.time, ...t };
    const s = this.solar;
    if (s) this.state.tod = todAt(s.altitude);
    this.applyTod();
    this.emit();
  }

  /** 시간대. 실제 단지에선 그 날짜의 대표 시각으로 옮긴다 */
  setTod(k: TodKey) {
    const s = this.solar;
    if (s) return this.setTime({ min: k === 'day' ? 14 * 60 : k === 'dusk' ? s.set - 25 : 21 * 60 + 30 });
    this.state.tod = k;
    this.applyTod();
    this.emit();
  }

  zoom(k: number) {
    if (this.state.mode === 'ext') this.orb.r = clamp(this.orb.r * k, 45, this.state.backdrop === 'site' ? 1100 : 650);
    else {
      this.cam.fov = clamp(this.cam.fov * k, 32, 80);
      this.cam.updateProjectionMatrix();
    }
  }

  /** 단지 → 세대: 창 앞까지 날아간 뒤 페이드로 실내 진입 */
  enter() {
    if (this.state.mode !== 'ext' || this.state.busy || this.state.backdrop !== 'demo') return;
    this.setBusy(true);
    this.flying = true;
    this.hv.visible = false;
    this.cb.onHover(null);
    const o = this.unitOrigin();
    const W = TY[this.unitType].W;
    const p = new THREE.Vector3(o.x + W / 2, o.y + 1.4, o.z + D);
    const s = this.cam.position.clone();
    const e = new THREE.Vector3(p.x + 5, p.y + 1.5, p.z + 20);
    const l0 = this.orbT.clone();
    const tmp = new THREE.Vector3();
    this.tween(1300, (k) => {
      this.cam.position.lerpVectors(s, e, k);
      this.cam.lookAt(tmp.lerpVectors(l0, p, k));
    }, async () => {
      await Promise.all([this.cb.fade(true), loadModels()]);
      this.state.mode = 'int';
      this.mountUnit();
      this.hl.visible = false;
      this.state.spot = Math.max(0, LAYOUTS[this.unitType].spots.findIndex((x) => x.n === '거실'));
      this.goSpot(this.state.spot, true);
      this.cam.fov = 68;
      this.cam.updateProjectionMatrix();
      this.flying = false;
      await this.cb.fade(false);
      this.setBusy(false);
    });
  }

  /** 실제 단지 세대: 평면 JSON으로 빈 세대를 만들어 실제 동·라인 자리에 놓고 들어간다 */
  async enterPlan(plan: PlanJSON, view: Omit<PlanView, 'id' | 'name' | 'azimuth'>, floor: number, at: { dong: string; line: string }, spotName = '거실') {
    if (this.state.mode !== 'ext' || this.state.busy) return;
    this.setBusy(true);
    this.hv.visible = false;
    this.cb.onHover(null);
    await this.cb.fade(true);
    if (this.unit) disposeUnit(this.unit);
    this.unit = buildPlanUnit(plan);
    this.planSpots = planSpots(plan);
    this.place = this.state.backdrop === 'site' ? (this.site?.place(at.dong, at.line) ?? null) : null;
    this.state.plan = { id: plan.id, name: plan.name, azimuth: this.place?.azimuth, ...view };
    this.state.floor = clamp(floor, 1, view.maxFloor);
    // 세대 로컬의 주 창 방향(+z)을 실제 방위각으로 돌린다
    this.unit.group.rotation.y = this.place ? Math.PI - (this.place.azimuth * Math.PI) / 180 : 0;
    this.unit.group.position.copy(this.planOrigin());
    this.S.add(this.unit.group);
    this.site?.focus(null, null);
    this.site?.setInside(this.place ? at.dong : null);
    this.state.mode = 'int';
    this.applyTod();
    this.hl.visible = false;
    const find = (n: string) => this.planSpots!.findIndex((x) => x.n === n);
    this.state.spot = Math.max(0, find(spotName) >= 0 ? find(spotName) : find('거실'));
    this.goSpot(this.state.spot, true);
    this.cam.fov = 68;
    this.cam.updateProjectionMatrix();
    await this.cb.fade(false);
    this.setBusy(false);
  }

  async exit() {
    if (this.state.busy) return;
    this.setBusy(true);
    await this.cb.fade(true);
    this.state.mode = 'ext';
    if (this.unit) disposeUnit(this.unit);
    this.unit = null;
    this.planSpots = null;
    this.place = null;
    this.site?.setInside(null);
    this.state.plan = null;
    this.cam.fov = 45;
    this.cam.updateProjectionMatrix();
    this.aimOrbit();
    this.orbT.copy(this.orbGoal);
    this.hl.visible = this.state.backdrop === 'demo';
    this.placeHighlight(this.hl, this.state.dong, this.state.line, this.state.floor);
    this.emit();
    await this.cb.fade(false);
    this.setBusy(false);
  }

  /** 실내 지점 이동 */
  goSpot(i: number, instant = false) {
    if (!this.unit) return;
    const spots = this.spots;
    this.state.spot = (i + spots.length) % spots.length;
    const s = spots[this.state.spot];
    const o = this.unit.group.position;
    const [tx, tz] = this.toWorld(s.x, s.z);
    const ty = o.y + EYE;
    const yaw = Math.atan2(-(s.lx - s.x), -(s.lz - s.z)) + this.unit.group.rotation.y;
    const pitch = s.p ?? 0;
    if (instant) Object.assign(this.look, { x: tx, y: ty, z: tz, yaw, pitch });
    else {
      const a = { ...this.look };
      const dy = Math.atan2(Math.sin(yaw - a.yaw), Math.cos(yaw - a.yaw));
      this.tween(850, (k) => {
        this.look.x = a.x + (tx - a.x) * k;
        this.look.y = a.y + (ty - a.y) * k;
        this.look.z = a.z + (tz - a.z) * k;
        this.look.yaw = a.yaw + dy * k;
        this.look.pitch = a.pitch + (pitch - a.pitch) * k;
      });
    }
    this.emit();
  }

  /** 같은 라인에서 층만 바꿔 창밖 뷰 비교 */
  async changeFloor(dir: number) {
    const nf = clamp(this.state.floor + dir, 1, this.state.plan?.maxFloor ?? FL);
    if (nf === this.state.floor || this.state.busy || !this.unit) return;
    this.setBusy(true);
    await this.cb.fade(true);
    this.state.floor = nf;
    const o = this.state.plan ? this.planOrigin() : this.unitOrigin();
    this.look.y += o.y - this.unit.group.position.y;
    this.unit.group.position.copy(o);
    if (!this.state.plan) this.placeHighlight(this.hl, this.state.dong, this.state.line, nf);
    this.emit();
    await this.cb.fade(false);
    this.setBusy(false);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.disposers.forEach((d) => d());
    if (this.unit) disposeUnit(this.unit);
    this.S.environment?.dispose();
    this.R.dispose();
    this.R.forceContextLoss();
  }

  /* ---------- 내부 ---------- */

  private emit() {
    this.cb.onChange({ ...this.state });
  }

  private setBusy(b: boolean) {
    this.state.busy = b;
    this.emit();
  }

  /** 지금 세대의 지점 목록 (실제 평면이면 평면에서 만든 지점) */
  get spots(): Spot[] {
    return this.planSpots ?? LAYOUTS[this.unitType].spots;
  }

  /** 평면 좌표 (0, 0)의 월드 위치: 세대 앞면 가운데를 동 앞면의 라인 자리에 맞춘다 */
  private planOrigin() {
    const y = (this.state.floor - 1) * FH;
    const p = this.place;
    if (!p || !this.unit) return new THREE.Vector3(0, y, 0);
    const [w, d] = this.unit.size;
    const front = new THREE.Vector3(w / 2, 0, d + OUTER).applyEuler(this.unit.group.rotation);
    return new THREE.Vector3(p.x - front.x, y, p.z - front.z);
  }

  /** 세대 로컬 (x, z) → 월드 */
  private toWorld(x: number, z: number): [number, number] {
    const { position: o, rotation } = this.unit!.group;
    const c = Math.cos(rotation.y);
    const s = Math.sin(rotation.y);
    return [o.x + x * c + z * s, o.z - x * s + z * c];
  }

  private dropSite(s: Surroundings) {
    this.S.remove(s.group);
    s.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshLambertMaterial[]) {
        m.map?.dispose();
        m.emissiveMap?.dispose();
        m.dispose();
      }
    });
  }

  private unitOrigin(dong = this.state.dong, line = this.state.line, floor = this.state.floor) {
    const d = DONGS[dong];
    return new THREE.Vector3(d.x - BW / 2 + LX[line], (floor - 1) * FH, d.z - D / 2);
  }

  private mountUnit() {
    if (this.unit) disposeUnit(this.unit);
    this.unit = buildUnit(this.unitType);
    this.unit.group.position.copy(this.unitOrigin());
    this.S.add(this.unit.group);
    this.applyTod();
  }

  private aimOrbit() {
    if (this.state.backdrop !== 'demo') {
      this.orbGoal.copy(this.site && this.siteDong ? this.site.center(this.siteDong) : new THREE.Vector3(0, 20, -40));
      return;
    }
    const d = DONGS[this.state.dong];
    this.orbGoal.set(d.x, clamp((this.state.floor - 1) * FH, 12, 55), d.z);
  }

  private placeHighlight(m: THREE.Mesh, dong: number, line: number, floor: number) {
    const d = DONGS[dong];
    const W = TY[LINES[line]].W;
    m.position.set(d.x - BW / 2 + LX[line] + W / 2, (floor - 1) * FH + FH / 2, d.z + D / 2 + 0.62);
    m.scale.set(W - 0.4, FH - 0.3, 1);
  }

  private envCube(top: number, bot: number, gnd: number) {
    const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const faces: HTMLCanvasElement[] = [];
    for (let f = 0; f < 6; f++) {
      const [c, x] = cvs(64, 64);
      if (f === 2 || f === 3) x.fillStyle = hex(f === 2 ? top : gnd);
      else {
        const g = x.createLinearGradient(0, 0, 0, 64);
        g.addColorStop(0, hex(top));
        g.addColorStop(0.48, hex(bot));
        g.addColorStop(0.56, hex(gnd));
        g.addColorStop(1, hex(gnd));
        x.fillStyle = g;
      }
      x.fillRect(0, 0, 64, 64);
      faces.push(c);
    }
    const t = new THREE.CubeTexture(faces);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  private applyTod() {
    const s = this.solar;
    const p = (this.light = s ? presetAt(s.altitude) : TOD[this.state.tod]);
    this.skyU.top.value.setHex(p.top);
    this.skyU.bot.value.setHex(p.bot);
    (this.S.fog as THREE.Fog).color.setHex(p.fog);
    this.S.environment?.dispose();
    this.S.environment = this.envCube(p.top, p.bot, p.gnd);
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.R.toneMappingExposure = p.exposure;
    this.ext.facadeMats.forEach((m) => (m.emissiveIntensity = p.windowGlow));
    this.ext.cityMat.emissiveIntensity = p.windowGlow * 0.9;
    this.site?.setGlow(p.windowGlow);
    this.unit?.lights.forEach((l) => (l.intensity = p.lamp));
    const m = getMaterials();
    m.ceil.emissiveIntensity = p.ceilingGlow;
    stdMats.forEach((s) => {
      if (s !== m.glass) s.envMapIntensity = p.env;
    });
  }

  /** 그림자 카메라: 실내에선 세대 주변만 좁게, 단지에선 넓게 */
  private updateSun() {
    const p = this.light;
    const inside = this.state.mode === 'int' && this.unit;
    const solar = this.solar;
    const dir = solar && solar.altitude > -1 ? new THREE.Vector3(...sunVector(solar)) : new THREE.Vector3(...p.sunPos).normalize();
    const mid = inside ? this.toWorld(this.unit!.size[0] / 2, this.unit!.size[1] / 2) : [0, 0];
    const c = inside
      ? new THREE.Vector3(mid[0], this.unit!.group.position.y + 1, mid[1])
      : new THREE.Vector3(this.orbT.x, 0, this.orbT.z);
    // 실제 단지에선 앞 동이 가리는 햇빛까지 나오도록 멀리서부터 비춘다
    const site = this.state.backdrop === 'site';
    const e = inside ? 9 : site ? 330 : 170;
    const far = inside ? (site ? 1300 : 90) : site ? 1500 : 700;
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(dir, far * 0.6);
    const sc = this.sun.shadow.camera;
    if (sc.right !== e || sc.far !== far * 1.4) {
      Object.assign(sc, { left: -e, right: e, top: e, bottom: -e, near: 1, far: far * 1.4 });
      sc.updateProjectionMatrix();
      // bias는 그림자 깊이 범위에 대한 비율이라 범위가 길면 줄인다
      this.sun.shadow.bias = inside && site ? -0.00003 : -0.0003;
    }
    // 실내에 있을 땐 자기 동 박스가 햇빛을 막지 않도록
    this.ext.buildings.forEach((b, i) => (b.castShadow = !(inside && !this.state.plan && i === this.state.dong)));
  }

  private tween(ms: number, fn: (k: number) => void, done?: () => void) {
    this.tweens.push({ t0: performance.now(), ms, fn, done });
  }

  private resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.R.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const w = this.tweens[i];
      const k = Math.min(1, (now - w.t0) / w.ms);
      w.fn(ease(k));
      if (k >= 1) {
        this.tweens.splice(i, 1);
        w.done?.();
      }
    }
    const { orb, orbT, cam } = this;
    if (this.state.mode === 'ext' && !this.flying) {
      orbT.lerp(this.orbGoal, 0.08);
      cam.position.set(
        orbT.x + orb.r * Math.cos(orb.ph) * Math.sin(orb.th),
        orbT.y + orb.r * Math.sin(orb.ph),
        orbT.z + orb.r * Math.cos(orb.ph) * Math.cos(orb.th),
      );
      cam.lookAt(orbT);
    }
    if (this.state.mode === 'int' && this.unit) {
      cam.position.set(this.look.x, this.look.y, this.look.z);
      cam.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ');
      const o = this.unit.group.position;
      const r = this.unit.group.rotation.y;
      const dx = this.look.x - o.x;
      const dz = this.look.z - o.z;
      this.cb.onLook(dx * Math.cos(r) - dz * Math.sin(r), dx * Math.sin(r) + dz * Math.cos(r), this.look.yaw - r);
    }
    this.updateSun();
    this.sky.position.copy(cam.position);
    this.R.render(this.S, cam);
  };

  /* ---------- 입력 ---------- */

  private aimRay(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.cam);
  }

  private hitDong(e: PointerEvent): string | null {
    if (!this.site) return null;
    this.aimRay(e);
    const h = this.ray.intersectObjects([...this.site.dongs.values()], false)[0];
    return h ? (h.object.userData.dong as string) : null;
  }

  private hitUnit(e: PointerEvent) {
    this.aimRay(e);
    const h = this.ray.intersectObjects(this.ext.buildings, false)[0];
    if (!h) return null;
    const dong = h.object.userData.dong as number;
    const lx = h.point.x - (DONGS[dong].x - BW / 2);
    let line = LX.findIndex((v, i) => lx >= v && lx < v + TY[LINES[i]].W);
    if (line < 0) line = lx < BW / 2 ? 0 : 3;
    return { dong, line, floor: clamp(Math.floor(h.point.y / FH) + 1, 1, FL) };
  }

  private bindInput() {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      c.addEventListener(t, f as EventListener, o);
      this.disposers.push(() => c.removeEventListener(t, f as EventListener));
    };
    const hideHover = () => {
      this.hv.visible = false;
      this.cb.onHover(null);
    };
    on('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      c.setPointerCapture(e.pointerId);
      c.style.cursor = 'grabbing';
    });
    on('pointermove', (e) => {
      if (this.drag) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        this.drag.moved += Math.abs(dx) + Math.abs(dy);
        if (this.state.mode === 'ext') {
          this.orb.th -= dx * 0.005;
          this.orb.ph = clamp(this.orb.ph + dy * 0.004, 0.03, 1.4);
          hideHover();
        } else {
          this.look.yaw += dx * 0.0042;
          this.look.pitch = clamp(this.look.pitch + dy * 0.0042, -1.2, 1.2);
        }
        return;
      }
      if (this.state.mode !== 'ext' || this.flying || e.pointerType === 'touch') return;
      if (this.state.backdrop !== 'demo') {
        const d = this.state.backdrop === 'site' ? this.hitDong(e) : null;
        return this.cb.onHover(d ? { label: `${d}동`, x: e.clientX, y: e.clientY } : null);
      }
      const h = this.hitUnit(e);
      if (!h) return hideHover();
      this.placeHighlight(this.hv, h.dong, h.line, h.floor);
      this.hv.visible = true;
      this.cb.onHover({ label: `${DONGS[h.dong].id}동 ${unitNo(h.floor, h.line)}호`, x: e.clientX, y: e.clientY });
    });
    on('pointerup', (e) => {
      if (this.drag && this.drag.moved < 6 && this.state.mode === 'ext' && !this.flying) {
        const site = this.state.backdrop === 'site' && !this.state.busy ? this.hitDong(e) : null;
        if (site) this.cb.onPickDong?.(site);
        const h = this.state.backdrop === 'demo' ? this.hitUnit(e) : null;
        if (h) this.select(h.dong, h.line, h.floor);
      }
      this.drag = null;
      c.style.cursor = 'grab';
    });
    on('pointerleave', () => {
      if (!this.drag) hideHover();
    });
    on('wheel', (e) => {
      e.preventDefault();
      this.zoom(1 + Math.sign(e.deltaY) * 0.08);
    }, { passive: false });
  }
}
