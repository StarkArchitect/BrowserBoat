import * as THREE from 'three';
import { TOWERS } from './constants.js';

function createFireShaderMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float sway = sin(uv.y * 4.5 - uTime * 7.2 + position.x * 0.18) * (0.6 + uv.y * 2.2) * uIntensity;
        p.x += sway;
        p.z += cos(uv.y * 3.8 - uTime * 5.8) * 0.45 * uv.y * uIntensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f*f*(3.0-2.0*f);
        return mix(
          mix(hash(i), hash(i+vec2(1.,0.)), u.x),
          mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.52;
        }
        return v;
      }

      void main() {
        vec2 uv = vUv;
        float xDist = abs(uv.x - 0.5) * 2.0;
        float taper = mix(0.95, 0.45, uv.y);
        float widthMask = 1.0 - smoothstep(0.08, taper, xDist);
        float verticalMask = smoothstep(0.0, 0.1, uv.y) * (1.0 - smoothstep(0.52, 1.0, uv.y));

        float n = fbm(vec2(uv.x * 5.0, uv.y * 4.5 - uTime * 3.8));
        float n2 = fbm(vec2(uv.x * 9.5 + 3.1, uv.y * 8.0 - uTime * 5.8));
        float flame = (n * 0.62 + n2 * 0.38) * widthMask * verticalMask * 1.45;
        flame *= uIntensity;

        if (flame < 0.06) discard;

        vec3 redEdge = vec3(0.85, 0.14, 0.02);
        vec3 orangeMid = vec3(1.05, 0.44, 0.05);
        vec3 yellowCore = vec3(1.15, 0.85, 0.26);

        vec3 col = mix(redEdge, orangeMid, smoothstep(0.08, 0.38, flame));
        col = mix(col, yellowCore, smoothstep(0.38, 0.82, flame));

        float alpha = clamp(flame * 0.88, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

function createFireSmokeMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uv.y * 3.0 - uTime * 1.8) * uv.y * 3.2;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f*f*(3.0-2.0*f);
        return mix(
          mix(hash(i), hash(i+vec2(1.,0.)), u.x),
          mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x),
          u.y
        );
      }
      void main() {
        float xDist = abs(vUv.x - 0.5) * 2.0;
        float n = noise(vec2(vUv.x * 4.0, vUv.y * 4.0 - uTime * 1.4));
        float mask = (1.0 - smoothstep(0.1, 0.95, xDist)) * smoothstep(0.1, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
        float a = mask * (0.4 + 0.6 * n) * uIntensity * 0.72;
        if (a < 0.03) discard;
        // Underlit orange-amber smoke near base transitioning to dark storm soot
        vec3 litBottom = vec3(0.75, 0.32, 0.12);
        vec3 sootTop = vec3(0.11, 0.12, 0.14);
        vec3 col = mix(litBottom, sootTop, smoothstep(0.1, 0.65, vUv.y));
        gl_FragColor = vec4(col, a);
      }
    `
  });
}

export class FireSystem {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'procedural_fire_system';

    this.leftUniforms = { uTime: { value: 0 }, uIntensity: { value: 0 } };
    this.rightUniforms = { uTime: { value: 0 }, uIntensity: { value: 0 } };

    // Left tower [21.3, 16.5, -885]: LARGE rolling fire climbing up the fractured tower
    this.leftPlume = this._createTowerFire(
      new THREE.Vector3(TOWERS.LEFT.x - 4.5, 4.0, TOWERS.LEFT.z - 11.4),
      34,
      68,
      this.leftUniforms,
      0xff7b22
    );
    this.group.add(this.leftPlume.grp);

    this.leftUpperPlume = this._createTowerFire(
      new THREE.Vector3(TOWERS.LEFT.x - 1.5, TOWERS.LEFT.y + 18.0, TOWERS.LEFT.z - 10.8),
      28,
      50,
      this.leftUniforms,
      0xff8d2e
    );
    this.group.add(this.leftUpperPlume.grp);

    // Right tower [-48, 16.5, -886]: distinct secondary mid-shaft eruption
    this.rightPlume = this._createTowerFire(
      new THREE.Vector3(TOWERS.RIGHT.x + 5.2, TOWERS.RIGHT.y + 4.5, TOWERS.RIGHT.z - 11.0),
      20,
      36,
      this.rightUniforms,
      0xff5c1a
    );
    this.group.add(this.rightPlume.grp);
  }

  _createTowerFire(pos, width, height, uniforms, lightColor) {
    const grp = new THREE.Group();
    grp.position.copy(pos);

    const smokeMat = createFireSmokeMaterial(uniforms);
    const smokeGeo = new THREE.PlaneGeometry(width * 1.35, height * 1.45, 6, 12);
    smokeGeo.translate(0, height * 0.65, -1.5);
    const smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
    smokeMesh.renderOrder = 4;
    grp.add(smokeMesh);

    const mat = createFireShaderMaterial(uniforms);
    const planeGeo = new THREE.PlaneGeometry(width, height, 8, 16);
    planeGeo.translate(0, height * 0.44, 0);

    const angles = [0, 0.45, -0.45, Math.PI * 0.5];
    for (let i = 0; i < angles.length; i++) {
      const m = new THREE.Mesh(planeGeo, mat);
      m.rotation.y = angles[i];
      m.position.set((i - 1.5) * 1.6, (i % 2) * 2.2, (i % 2 ? 0.8 : -0.8));
      m.renderOrder = 6;
      grp.add(m);
    }

    const light = new THREE.PointLight(lightColor, 0, 185, 1.3);
    light.position.set(0, height * 0.35, -8);
    grp.add(light);

    return { grp, light };
  }

  update(simTime, leftIntensity, rightIntensity) {
    this.leftUniforms.uTime.value = simTime;
    this.leftUniforms.uIntensity.value = leftIntensity;
    this.leftPlume.grp.visible = leftIntensity > 0.02;
    this.leftPlume.light.intensity = leftIntensity * (220 + Math.sin(simTime * 21.0) * 45);
    this.leftUpperPlume.grp.visible = leftIntensity > 0.12;
    this.leftUpperPlume.light.intensity = leftIntensity * 140;

    this.rightUniforms.uTime.value = simTime + 3.7;
    this.rightUniforms.uIntensity.value = rightIntensity;
    this.rightPlume.grp.visible = rightIntensity > 0.02;
    this.rightPlume.light.intensity = rightIntensity * (180 + Math.cos(simTime * 17.0) * 35);
  }
}
