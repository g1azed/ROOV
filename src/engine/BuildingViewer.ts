// 단일 건물 뷰어. 실제 건물 GLB(Codex 제작, public/models)를 지면 위에 놓고 궤도 카메라로 돌려 본다.
// 단지 엔진(Engine)과 달리 세대 진입은 없다. 건물 크기에 맞춰 카메라·안개·그림자 범위를 잡는다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TodKey } from './config';
import { envCube, makeSky, type SkyUniforms } from './sky';
import { TOD } from './timeOfDay';
import { clamp } from './util';

export interface BuildingViewerOptions {
  /** public/models/<model>.glb */
  model: string;
  /** 강조할 재질 이름 (예: 'glass-signiel'). 멀리언 등 다른 재질은 그대로 둔다 */
  highlightMaterial?: string;
  onReady?(): void;
  onError?(err: unknown): void;
}

const ACCENT = new THREE.Color(0x1f5eff);

export class BuildingViewer {
  private R: THREE.WebGLRenderer;
  private S = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(40, 1, 1, 20000);
  private sky: THREE.Mesh;
  private skyU: SkyUniforms;
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8a8576, 1.2);
  private sun = new THREE.DirectionalLight(0xffffff, 7);
  private ground: THREE.Mesh<THREE.CircleGeometry, THREE.MeshLambertMaterial>;
  private mats: THREE.MeshStandardMaterial[] = [];
  private hlMats: THREE.MeshStandardMaterial[] = [];
  private size = new THREE.Vector3(100, 100, 100);
  private orb = { th: 0.7, ph: 0.12, r: 800 };
  private orbGoal = { th: 0.7, ph: 0.12, r: 800 };
  private target = new THREE.Vector3();
  private tod: TodKey = 'day';
  private highlighted = false;
  private raf = 0;
  private drag: { x: number; y: number } | null = null;
  private disposers: (() => void)[] = [];
  private disposed = false;

  constructor(private canvas: HTMLCanvasElement, private opt: BuildingViewerOptions) {
    const R = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFShadowMap;
    this.R = R;

    ({ mesh: this.sky, uniforms: this.skyU } = makeSky(9000));
    this.S.fog = new THREE.Fog(0xffffff, 1000, 8000);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(8500, 64), new THREE.MeshLambertMaterial());
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.S.add(this.sky, this.hemi, this.sun, this.sun.target, this.ground);

    this.applyTod();
    this.bindInput();
    this.resize();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(canvas);
    this.disposers.push(() => ro.disconnect());
    this.raf = requestAnimationFrame(this.frame);
    this.load();
  }

  /* ---------- 공개 API ---------- */

  setTod(k: TodKey) {
    this.tod = k;
    this.applyTod();
  }

  /** 강조 부품을 코발트색으로 비춘다 */
  setHighlight(on: boolean) {
    this.highlighted = on;
    this.applyTod();
  }

  zoom(k: number) {
    const s = Math.max(this.size.x, this.size.y, this.size.z);
    this.orbGoal.r = clamp(this.orbGoal.r * k, s * 0.35, s * 6);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.disposers.forEach((d) => d());
    this.S.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => {
        Object.values(m).forEach((v) => v instanceof THREE.Texture && v.dispose());
        m.dispose();
      });
    });
    this.S.environment?.dispose();
    this.R.dispose();
  }

  /* ---------- 내부 ---------- */

  private async load() {
    try {
      const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${this.opt.model}.glb`);
      if (this.disposed) return;
      const root = gltf.scene;
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.castShadow = true;
        o.receiveShadow = true;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          if (!(m instanceof THREE.MeshStandardMaterial) || this.mats.includes(m)) return;
          this.mats.push(m);
          m.userData.baseEmissive = m.emissive.clone();
          if (m.name === this.opt.highlightMaterial) this.hlMats.push(m);
        });
      });
      this.S.add(root);
      this.frameModel(root);
      this.applyTod();
      this.opt.onReady?.();
    } catch (e) {
      this.opt.onError?.(e);
    }
  }

  /** 모델 크기에 맞춰 궤도 중심·거리, 안개, 그림자 범위를 잡는다 */
  private frameModel(root: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(root);
    box.getSize(this.size);
    const s = Math.max(this.size.x, this.size.y, this.size.z);
    this.target.set(0, this.size.y * 0.42, 0);
    // 건물 전체 높이가 보이는 화면(모바일은 하단 시트 위 절반)에 들어오는 거리
    const w = this.canvas.clientWidth || innerWidth;
    const visible = w > 700 ? 0.92 : 0.5;
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    const fitV = (this.size.y * 0.62) / (tanV * visible);
    const fitH = (Math.max(this.size.x, this.size.z) * 0.6) / (tanV * Math.min(1, this.cam.aspect));
    this.orbGoal.r = Math.max(fitV, fitH, s * 0.6);
    this.orb.r = this.orbGoal.r * 1.5; // 처음엔 조금 멀리서 다가오며 시작
    this.cam.near = Math.max(0.5, s / 2000);
    this.cam.far = s * 30;
    this.cam.updateProjectionMatrix();
    const fog = this.S.fog as THREE.Fog;
    fog.near = s * 2;
    fog.far = s * 14;
    this.sky.scale.setScalar((s * 16) / 9000);
    this.ground.scale.setScalar((s * 15) / 8500);
    const sc = this.sun.shadow.camera;
    const half = Math.max(this.size.x, this.size.z) * 0.5 + this.size.y * 0.9;
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.near = 1;
    sc.far = s * 6;
    sc.updateProjectionMatrix();
    this.applyTod();
  }

  private applyTod() {
    const p = TOD[this.tod];
    this.skyU.top.value.setHex(p.top);
    this.skyU.bot.value.setHex(p.bot);
    (this.S.fog as THREE.Fog).color.setHex(p.fog);
    this.S.environment?.dispose();
    this.S.environment = envCube(p.top, p.bot, p.gnd);
    this.ground.material.color.setHex(p.gnd);
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunIntensity;
    // 프리셋의 태양 방향은 단지(수백 m) 기준이라 모델 크기에 맞춰 늘린다
    const s = Math.max(this.size.x, this.size.y, this.size.z);
    this.sun.position.set(...p.sunPos).normalize().multiplyScalar(s * 2.5);
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.R.toneMappingExposure = p.exposure;
    for (const m of this.mats) {
      m.envMapIntensity = Math.max(p.env, 0.35) * 1.4;
      const hl = this.highlighted && this.hlMats.includes(m);
      m.emissive.copy(hl ? ACCENT : (m.userData.baseEmissive as THREE.Color));
      m.emissiveIntensity = hl ? 0.55 + p.windowGlow * 0.3 : 1;
    }
  }

  private bindInput() {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      c.addEventListener(t, f as EventListener, o);
      this.disposers.push(() => c.removeEventListener(t, f as EventListener));
    };
    on('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
      c.style.cursor = 'grabbing';
    });
    on('pointermove', (e) => {
      if (!this.drag) return;
      this.orbGoal.th -= (e.clientX - this.drag.x) * 0.006;
      this.orbGoal.ph = clamp(this.orbGoal.ph + (e.clientY - this.drag.y) * 0.004, -0.05, 1.35);
      this.drag = { x: e.clientX, y: e.clientY };
    });
    const up = () => {
      this.drag = null;
      c.style.cursor = '';
    };
    on('pointerup', up);
    on('pointercancel', up);
    on('wheel', (e) => {
      e.preventDefault();
      this.zoom(Math.exp(e.deltaY * 0.0012));
    }, { passive: false });
  }

  private resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.R.setSize(w, h, false);
    this.cam.aspect = w / h;
    // 건물이 패널에 가리지 않게 화면 중심을 옮긴다: 넓은 화면은 왼쪽 패널(약 376px) 오른쪽, 700px 이하는 하단 시트 위
    if (w > 700) this.cam.setViewOffset(w, h, -188, 0, w, h);
    else this.cam.setViewOffset(w, h, 0, h * 0.22, w, h);
    this.cam.updateProjectionMatrix();
  }

  private frame = () => {
    this.raf = requestAnimationFrame(this.frame);
    const k = 0.12;
    this.orb.th += (this.orbGoal.th - this.orb.th) * k;
    this.orb.ph += (this.orbGoal.ph - this.orb.ph) * k;
    this.orb.r += (this.orbGoal.r - this.orb.r) * 0.07;
    const { th, ph, r } = this.orb;
    this.cam.position.set(
      this.target.x + Math.sin(th) * Math.cos(ph) * r,
      Math.max(2, this.target.y + Math.sin(ph) * r),
      this.target.z + Math.cos(th) * Math.cos(ph) * r,
    );
    this.cam.lookAt(this.target);
    this.sky.position.copy(this.cam.position);
    this.R.render(this.S, this.cam);
  };
}
