import * as THREE from 'three';
import { computeScores } from './analysis';
import { cvs } from './canvas';
import {
  BW, D, DONGS, EYE, FH, FL, LINES, LX, TY,
  type Backdrop, type PlanView, type TodKey, type UnitType, type ViewScore, type ViewState, unitNo,
} from './config';
import { buildExterior, makeHighlight, type Exterior } from './exterior';
import { LAYOUTS, type Spot } from './interior/layouts';
import { buildPlanUnit, planSpots, type PlanJSON } from './interior/plan';
import { loadUnitGlb, type UnitGlbSrc } from './interior/unitGlb';
import { getMaterials } from './interior/materials';
import { buildUnit, disposeUnit, type UnitModel } from './interior/unit';
import { stdMats } from './materials';
import { loadModels } from './models';
import { loadSite, SITE_FH, type Site } from './site';
import { TOD } from './timeOfDay';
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
  /** 실내에서 매 프레임 시선 갱신 (평면도 시야 부채꼴). px,pz = 세대 로컬 좌표 */
  onLook(px: number, pz: number, yaw: number): void;
  /** 실제 단지 매스에서 동을 눌렀을 때 (동 번호, 예: 1705) */
  onPickDong?(dong: string): void;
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

const SKY_VERT = 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const SKY_FRAG = `uniform vec3 top;uniform vec3 bot;varying vec3 p;
void main(){float h=clamp(p.y*1.7+.06,0.,1.);gl_FragColor=vec4(mix(bot,top,pow(h,.65)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

export class Engine {
  readonly state: ViewState = { dong: 1, line: 0, floor: 18, mode: 'ext', tod: 'day', spot: 2, busy: false, plan: null, backdrop: 'demo' };
  /** 실제 평면 세대를 띄우는 자리: 가상 단지 동쪽 빈터. 창밖은 가상 풍경 (근사 풍경은 3단계) */
  static readonly PLAN_SITE = new THREE.Vector3(70, 0, 40);

  private R: THREE.WebGLRenderer;
  private S = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(45, 1, 0.06, 3200);
  private sky: THREE.Mesh;
  private skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8a8576, 1.4);
  private sun = new THREE.DirectionalLight(0xffffff, 7);
  private ext: Exterior;
  private hl = makeHighlight(0x1f5eff, 0.6);
  private hv = makeHighlight(0xffffff, 0.45);
  private unit: UnitModel | null = null;
  private site: Site | null = null;
  private siteFocus: { dong: string | null; floor: number | null } = { dong: null, floor: null };
  /** 실제 단지용 빈 땅 (데모 단지의 잔디·도로 대신) */
  private bare = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshLambertMaterial({ color: 0xc9ccc6 }));
  private backdropReq = 0;
  /** 매스에서 고를 수 있는 동 (3D 세대가 준비된 동) */
  private selectable = new Set<string>();
  private planSpots: Spot[] | null = null;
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
    this.bare.rotation.x = -Math.PI / 2;
    this.bare.receiveShadow = true;
    this.bare.visible = false;
    this.S.add(this.bare);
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

  /**
   * 단지 화면 배경을 바꾼다. 실제 단지는 근사 배치 매스(site), 매스 데이터가 없으면 빈 땅(empty).
   * 가상 데모 단지를 실제 단지 뒤에 쓰지 않는다 (docs/mvp-plan.md Q2).
   */
  async setBackdrop(kind: Backdrop, src?: string) {
    const req = ++this.backdropReq;
    let site: Site | null = null;
    if (kind === 'site') {
      try {
        site = await loadSite(src!);
      } catch (e) {
        console.warn('[site] 배치 매스 로드 실패, 배치 준비 중으로 표시', e);
        kind = 'empty';
      }
      if (req !== this.backdropReq) return site?.dispose();
    }
    this.site?.dispose();
    this.site = site;
    if (site) this.S.add(site.group);
    this.state.backdrop = kind;
    this.siteFocus = { dong: null, floor: null };
    site?.focus(null, null);
    this.showBackdrop();
    // 실제 단지(약 300m)는 단지 전체가 들어오게 멀리서 시작
    this.orb.r = kind === 'site' ? 380 : 250;
    if (this.state.mode === 'ext') {
      this.aimOrbit();
      this.orbT.copy(this.orbGoal);
    }
    this.emit();
  }

  /** 매스에서 고를 수 있는 동 번호. 나머지는 툴팁에 "3D 세대 준비 중" */
  setSelectableDongs(ids: string[]) {
    this.selectable = new Set(ids);
  }

  /** 실제 단지 매스에서 동·층 강조 + 카메라 */
  focusSite(dong: string | null, floor: number | null) {
    this.siteFocus = { dong, floor };
    this.site?.focus(dong, floor);
    if (this.state.mode === 'ext' && !this.flying) this.aimOrbit();
  }

  /** 단지 화면 배경 보이기 (실내에선 창밖용으로 데모 단지를 쓴다: 근사 풍경은 3단계) */
  private showBackdrop() {
    const demo = this.state.backdrop === 'demo' || this.state.mode === 'int';
    this.ext.root.visible = demo;
    this.bare.visible = !demo;
    if (this.site) this.site.group.visible = !demo;
    this.hl.visible = this.state.mode === 'ext' && this.state.backdrop === 'demo';
    // 근사 매스는 멀리서 단지 전체를 보므로 안개를 뒤로 민다
    const fog = this.S.fog as THREE.Fog;
    [fog.near, fog.far] = demo ? [260, 1350] : [700, 2400];
  }

  setTod(k: TodKey) {
    this.state.tod = k;
    this.applyTod();
    this.emit();
  }

  zoom(k: number) {
    if (this.state.mode === 'ext') this.orb.r = clamp(this.orb.r * k, 45, 650);
    else {
      this.cam.fov = clamp(this.cam.fov * k, 32, 80);
      this.cam.updateProjectionMatrix();
    }
  }

  /** 단지 → 세대: 창 앞까지 날아간 뒤 페이드로 실내 진입 */
  enter() {
    if (this.state.mode !== 'ext' || this.state.busy) return;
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

  /** 실제 단지 세대: 평면 JSON으로 빈 세대를 만들어 바로 들어간다 */
  async enterPlan(plan: PlanJSON, view: Omit<PlanView, 'id' | 'name'>, floor: number, spot = '거실', glb?: UnitGlbSrc) {
    if (this.state.mode !== 'ext' || this.state.busy) return;
    this.setBusy(true);
    this.hv.visible = false;
    this.cb.onHover(null);
    // GLB 세대가 있으면 페이드 동안 불러오고, 실패하면 평면 JSON으로 만든 절차적 세대
    const [, model] = await Promise.all([
      this.cb.fade(true),
      glb
        ? loadUnitGlb(glb, plan).catch((e) => {
            console.warn('[unit] 세대 GLB 로드 실패, 절차적 세대 사용', e);
            return null;
          })
        : null,
    ]);
    if (this.unit) disposeUnit(this.unit);
    this.unit = model ?? buildPlanUnit(plan);
    this.planSpots = planSpots(plan);
    this.state.plan = { id: plan.id, name: plan.name, ...view };
    this.state.floor = clamp(floor, 1, view.maxFloor);
    this.unit.group.position.copy(this.planOrigin());
    this.S.add(this.unit.group);
    this.state.mode = 'int';
    this.showBackdrop();
    this.applyTod();
    const at = (n: string) => this.planSpots!.findIndex((x) => x.n === n);
    this.state.spot = Math.max(0, at(spot) >= 0 ? at(spot) : at('거실'));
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
    this.state.plan = null;
    this.cam.fov = 45;
    this.cam.updateProjectionMatrix();
    this.aimOrbit();
    this.orbT.copy(this.orbGoal);
    this.showBackdrop();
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
    const tx = o.x + s.x, ty = o.y + EYE, tz = o.z + s.z;
    const yaw = Math.atan2(-(s.lx - s.x), -(s.lz - s.z));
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

  private planOrigin() {
    return Engine.PLAN_SITE.clone().setY((this.state.floor - 1) * FH);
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
      const d = this.site && this.siteFocus.dong ? this.site.dongs.get(this.siteFocus.dong) : undefined;
      const b = d?.box ?? this.site?.box;
      if (!b) return void this.orbGoal.set(0, 10, 0);
      const c = b.getCenter(new THREE.Vector3());
      const f = this.siteFocus.floor;
      this.orbGoal.set(c.x, d ? clamp(f ? (f - 1) * SITE_FH : c.y, 12, 55) : 15, c.z);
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
    const p = TOD[this.state.tod];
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
    this.unit?.lights.forEach((l) => (l.intensity = p.lamp));
    this.unit?.lightMapped?.forEach((m) => (m.lightMapIntensity = p.lightMap));
    const m = getMaterials();
    m.ceil.emissiveIntensity = p.ceilingGlow;
    stdMats.forEach((s) => {
      if (s !== m.glass) s.envMapIntensity = p.env;
    });
  }

  /** 그림자 카메라: 실내에선 세대 주변만 좁게, 단지에선 넓게 */
  private updateSun() {
    const p = TOD[this.state.tod];
    const inside = this.state.mode === 'int' && this.unit;
    const dir = new THREE.Vector3(...p.sunPos).normalize();
    const c = inside
      ? this.unit!.group.position.clone().add(new THREE.Vector3(this.unit!.size[0] / 2, 1, this.unit!.size[1] / 2))
      : new THREE.Vector3(this.orbT.x, 0, this.orbT.z);
    const e = inside ? 9 : this.state.backdrop === 'site' ? 230 : 170;
    const far = inside ? 90 : 700;
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(dir, far * 0.6);
    const sc = this.sun.shadow.camera;
    if (sc.right !== e) {
      Object.assign(sc, { left: -e, right: e, top: e, bottom: -e, near: 1, far: far * 1.4 });
      sc.updateProjectionMatrix();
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
      this.cb.onLook(this.look.x - o.x, this.look.z - o.z, this.look.yaw);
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

  /** 실제 단지 매스에서 마우스 아래 동 번호 */
  private hitDong(e: PointerEvent): string | null {
    if (!this.site || this.state.backdrop !== 'site') return null;
    this.aimRay(e);
    return (this.ray.intersectObjects(this.site.pickables, false)[0]?.object.userData.dong as string | undefined) ?? null;
  }

  private hitUnit(e: PointerEvent) {
    if (this.state.backdrop !== 'demo') return null;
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
      this.site?.hover(null);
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
      if (this.state.backdrop === 'site') {
        const d = this.hitDong(e);
        if (!d) return hideHover();
        this.site!.hover(d);
        this.cb.onHover({ label: this.selectable.has(d) ? `${d}동` : `${d}동 · 3D 세대 준비 중`, x: e.clientX, y: e.clientY });
        return;
      }
      const h = this.hitUnit(e);
      if (!h) return hideHover();
      this.placeHighlight(this.hv, h.dong, h.line, h.floor);
      this.hv.visible = true;
      this.cb.onHover({ label: `${DONGS[h.dong].id}동 ${unitNo(h.floor, h.line)}호`, x: e.clientX, y: e.clientY });
    });
    on('pointerup', (e) => {
      if (this.drag && this.drag.moved < 6 && this.state.mode === 'ext' && !this.flying) {
        const d = this.hitDong(e);
        if (d && this.selectable.has(d)) this.cb.onPickDong?.(d);
        const h = this.hitUnit(e);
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
