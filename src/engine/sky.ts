// 하늘 그라디언트 셰이더와 캔버스 환경맵. Engine(단지)과 BuildingViewer(단일 건물)가 함께 쓴다.
import * as THREE from 'three';
import { cvs } from './canvas';

const SKY_VERT = 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const SKY_FRAG = `uniform vec3 top;uniform vec3 bot;varying vec3 p;
void main(){float h=clamp(p.y*1.7+.06,0.,1.);gl_FragColor=vec4(mix(bot,top,pow(h,.65)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

export type SkyUniforms = { top: { value: THREE.Color }; bot: { value: THREE.Color } };

/** 카메라를 감싸는 하늘 구. 안개를 받지 않고 항상 맨 뒤에 그린다 */
export function makeSky(radius: number) {
  const uniforms: SkyUniforms = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 16),
    new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG }),
  );
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}

/** PMREM 대신 쓰는 캔버스 그라디언트 큐브맵 (일부 GPU에서 PMREM이 검게 나오는 문제 회피) */
export function envCube(top: number, bot: number, gnd: number) {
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
