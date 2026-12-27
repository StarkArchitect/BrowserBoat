import * as THREE from 'three';

export class WeatherSystem {
  constructor(sunDir) {
    this.group = new THREE.Group();
    this.group.name = 'weather_and_sky';
    this.sunDir = sunDir.clone().normalize();

    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDir },
      uZenith: { value: new THREE.Color(0x16202c) },
      uStormCloud: { value: new THREE.Color(0x283546) },
      uHorizon: { value: new THREE.Color(0xc97b42) },
      uSunGlow: { value: new THREE.Color(0xffca7a) }
    };

    this._buildSkyDome();
    this._buildRain();
  }

  _buildSkyDome() {
    const geo = new THREE.SphereGeometry(2200, 32, 20);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uStormCloud;
        uniform vec3 uHorizon;
        uniform vec3 uSunGlow;
        varying vec3 vDir;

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
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = m * p * 2.02;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);

          // Late sunlight breaking beneath dark blue-grey storm clouds
          vec3 sky = mix(uHorizon, uStormCloud, smoothstep(0.0, 0.24, h));
          sky = mix(sky, uZenith, smoothstep(0.18, 0.82, h));

          if (d.y < 0.0) {
            sky = mix(uHorizon * 0.6, vec3(0.06, 0.09, 0.12), clamp(-d.y * 5.0, 0.0, 1.0));
          }

          float sunDot = max(dot(d, uSunDir), 0.0);
          sky += uSunGlow * pow(sunDot, 7.0) * 0.42;
          sky += uSunGlow * pow(sunDot, 90.0) * 0.95;
          sky += vec3(1.0, 0.95, 0.82) * smoothstep(0.9985, 0.9996, sunDot) * 1.8;

          // Heavy layered blue-grey SF coastal storm deck with amber underlit rims
          if (d.y > 0.03) {
            vec2 cuv = d.xz / (d.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.004);
            float c = fbm(cuv) * 0.72 + fbm(cuv * 2.3 - vec2(uTime * 0.006, 0.0)) * 0.28;
            float cloudMask = smoothstep(0.36, 0.78, c) * smoothstep(0.03, 0.22, d.y);
            float underLit = smoothstep(0.35, 0.85, pow(sunDot, 2.5)) * (1.0 - smoothstep(0.06, 0.35, d.y));
            vec3 cloudCol = mix(vec3(0.11, 0.15, 0.20), vec3(0.32, 0.38, 0.46), 1.0 - c);
            cloudCol = mix(cloudCol, vec3(0.92, 0.60, 0.32), underLit * 0.68);
            sky = mix(sky, cloudCol, cloudMask * 0.86);
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.skyDome.name = 'storm_sky_dome';
    this.group.add(this.skyDome);
  }

  bakeEnvironment(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const cloneDome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), this.skyDome.material);
    envScene.add(cloneDome);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshBasicMaterial({ color: 0x20262e })
    );
    ground.rotation.x = -Math.PI * 0.5;
    ground.position.y = -4;
    envScene.add(ground);
    const rt = pmrem.fromScene(envScene, 0.035);
    cloneDome.geometry.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    pmrem.dispose();
    return rt.texture;
  }

  _buildRain() {
    this.maxRain = 1050;
    const positions = new Float32Array(this.maxRain * 6);
    for (let i = 0; i < this.maxRain; i++) {
      const rx = (Math.random() - 0.5) * 62;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 62;
      const len = 0.85 + Math.random() * 0.55;
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.14;
      positions[i * 6 + 4] = ry - len;
      positions[i * 6 + 5] = rz + 0.12;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xc2d5e8,
      transparent: true,
      opacity: 0.24
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.activeRain = 700;
    this.group.add(this.rainLines);
  }

  setRainCount(count) {
    this.activeRain = Math.min(this.maxRain, Math.max(0, count));
    this.rainLines.geometry.setDrawRange(0, this.activeRain * 2);
    this.rainLines.visible = this.activeRain > 0;
  }

  update(simTime, focusPos) {
    this.skyUniforms.uTime.value = simTime;
    this.skyDome.position.set(focusPos.x, 0, focusPos.z);

    if (!this.rainLines.visible) return;
    // Animate rain loop offset relative to focus position (zero per-frame alloc)
    this.rainLines.position.set(
      focusPos.x,
      ((simTime * -24) % 14) + 12,
      focusPos.z
    );
  }
}
