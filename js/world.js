// 城市場景：天空、日夜光源、地形、道路、水面、建築、樹木、鐵路高架與山脈
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { pairs, rng, canvasTex, Kit, clamp, lerp, smooth, sharedLambert } from './util.js';

const V3 = THREE.Vector3;

// 由折線產生帶狀面（含斜接），回傳 {pos, uv, idx}
export function ribbon(out, pts, width, y, color, yFn) {
  const n = pts.length;
  let dist = 0;
  const base = out.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let d1x = p[0] - a[0], d1z = p[1] - a[1], d2x = b[0] - p[0], d2z = b[1] - p[1];
    const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
    if (i === 0) { d1x = d2x / l2; d1z = d2z / l2; } else { d1x /= l1; d1z /= l1; }
    if (i === n - 1) { d2x = d1x; d2z = d1z; } else { d2x /= l2; d2z /= l2; }
    let nx = -(d1z + d2z), nz = d1x + d2x;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl; nz /= nl;
    const miter = clamp(1 / Math.max(0.35, nx * -d1z + nz * d1x), 1, 2);
    if (i) dist += l1;
    const hw = (width / 2) * miter, yy = yFn ? yFn(p[0], p[1]) + y : y;
    out.pos.push(p[0] + nx * hw, yy, p[1] + nz * hw, p[0] - nx * hw, yy, p[1] - nz * hw);
    out.uv.push(0, dist / 12, 1, dist / 12);
    if (color) out.col.push(color.r, color.g, color.b, color.r, color.g, color.b);
    if (i) { const k = base + i * 2; out.idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
}
export const newOut = () => ({ pos: [], uv: [], col: [], idx: [] });
export function toGeo(o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  if (o.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  g.setIndex(o.idx);
  g.computeVertexNormals();
  return g;
}
function flatPoly(out, pts, y, color) {
  const v = pts.map((p) => new THREE.Vector2(p[0], p[1]));
  if (THREE.ShapeUtils.isClockWise(v)) v.reverse();
  const base = out.pos.length / 3;
  for (const p of v) {
    out.pos.push(p.x, y, p.y);
    out.uv.push(p.x / 12, p.y / 12);
    if (color) out.col.push(color.r, color.g, color.b);
  }
  // x-z 平面與 x-y 手性相反，翻轉三角形使法線朝上
  for (const t of THREE.ShapeUtils.triangulateShape(v, [])) out.idx.push(base + t[0], base + t[2], base + t[1]);
}

export const railHeight = (x) => 9.2 * smooth(-2450, -1950, x) + 0.6;

export class World {
  constructor(scene, renderer, city, quality) {
    this.scene = scene; this.renderer = renderer; this.city = city; this.q = quality;
    this.small = []; // 高空時隱藏的小物件
    this.nightMats = []; // {mat, day, night} emissive 強度
    this.night = 0;
    this.uTime = { value: 0 };
    this.sky();
    this.lights();
    this.ground();
    this.flats();
    this.roads();
    this.water();
    this.buildings();
    this.trees();
    this.railway();
    this.mountains();
    this.lamps();
    this.setHour(8);
  }

  // ---------- 天空 ----------
  sky() {
    this.skyU = {
      sun: { value: new V3(0, 1, 0) }, zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
      glow: { value: new THREE.Color() }, night: { value: 0 }, time: this.uTime,
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: `
        varying vec3 vD; uniform vec3 sun,zen,hor,glow; uniform float night,time;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
        void main(){
          vec3 d = normalize(vD); float y = max(d.y,0.);
          vec3 c = mix(hor, zen, pow(y,.55));
          float sd = max(dot(d,sun),0.);
          c += glow * (pow(sd,6.)*.35 + pow(sd,60.)*.5) * (1.-night);
          c += vec3(1.,.93,.78) * smoothstep(.9994,.9997,sd) * 3. * (1.-night);
          vec3 moon = normalize(vec3(-.45,.55,-.6)); float md = dot(d,moon);
          c += vec3(.9,.93,1.) * smoothstep(.99975,.99985,md) * night;
          c += vec3(.25,.3,.45) * pow(max(md,0.),90.) * night * .5;
          if(d.y>.02){
            vec2 cp = d.xz/(d.y+.12)*1.5 + vec2(time*.004,0.);
            float cl = smoothstep(.5,.82,fbm(cp)) * smoothstep(.02,.22,d.y);
            c = mix(c, mix(vec3(1.)*(.55+.45*sun.y)+glow*.35, hor*1.6+.015, night), cl*.72);
            vec2 sp = d.xz/(1.+d.y)*170.; vec2 id = floor(sp);
            float st = step(.988,h(id)) * smoothstep(.45,.0,length(fract(sp)-.5));
            c += st*night*(1.-cl)*(.6+.4*sin(time*2.+h(id+3.)*40.))*smoothstep(.02,.3,d.y);
          }
          gl_FragColor = vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.dome.onBeforeRender = (r, s, cam) => {
      this.dome.position.setFromMatrixPosition(cam.matrixWorld);
      this.dome.updateMatrixWorld();
      this.dome.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, this.dome.matrixWorld);
    };
    this.scene.add(this.dome);
    this.scene.fog = new THREE.Fog(0xcfe0e6, 2500, 13000);
  }

  lights() {
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x7d8468, 1.4);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.castShadow = this.q.shadow > 0;
    this.sun.shadow.mapSize.set(this.q.shadow || 1024, this.q.shadow || 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.hemi, this.sun, this.sun.target);
  }

  setHour(h) {
    this.hour = h = ((h % 24) + 24) % 24;
    // 日出約 6 時、日落約 18 時；太陽由東經南天到西
    const a = ((h - 6) / 12) * Math.PI;
    const elev = Math.sin(a);
    const dir = new V3(Math.cos(a), elev, 0.42).normalize();
    const day = smooth(-0.12, 0.28, elev);
    const night = 1 - smooth(-0.22, 0.1, elev);
    const dusk = clamp(1 - Math.abs(elev - 0.03) / 0.33, 0, 1);
    this.night = night;
    const mix = (d, k, n) => new THREE.Color(d).lerp(new THREE.Color(k), dusk).lerp(new THREE.Color(n), night * (1 - dusk * 0.45));
    const hor = mix('#c4dbe6', '#f3b98a', '#1b2a44');
    const zen = mix('#3f86c4', '#54709f', '#050b1a');
    this.skyU.sun.value.copy(dir);
    this.skyU.zen.value.copy(zen);
    this.skyU.hor.value.copy(hor);
    this.skyU.glow.value.set(dusk > 0.3 ? '#ff9a4d' : '#fff0cf').multiplyScalar(0.4 + dusk * 0.6);
    this.skyU.night.value = night;
    this.scene.fog.color.copy(hor);
    this.sunDir = elev > -0.06 ? dir : new V3(-0.45, 0.75, -0.6).normalize();
    this.sun.color.copy(mix('#fff4e0', '#ffb070', '#a9bdf0'));
    this.sun.intensity = lerp(0.95, 3.0, day) * (elev > -0.06 ? clamp(0.25 + elev * 6, 0.12, 1) : 1);
    this.hemi.color.copy(mix('#dcecf7', '#f0c6a8', '#6f86bd'));
    this.hemi.groundColor.copy(mix('#8d8c6c', '#80695a', '#3a4256'));
    this.hemi.intensity = lerp(1.7, 1.55, day);
    for (const m of this.nightMats) {
      const v = lerp(m.day, m.night, night);
      if (m.prop === 'opacity') { m.mat.opacity = v; m.mat.visible = v > 0.02; } else m.mat.emissiveIntensity = v;
    }
    if (this.waterMat?.uniforms?.sunDirection) {
      this.waterMat.uniforms.sunDirection.value.copy(this.sunDir);
      this.waterMat.uniforms.uSky.value.copy(zen).lerp(hor, 0.5);
      this.waterMat.uniforms.sunColor.value.copy(this.sun.color).multiplyScalar(lerp(0.3, 1, day));
      this.waterMat.uniforms.waterColor.value.copy(mix('#1f6a6b', '#3a5a5c', '#071722'));
    } else if (this.waterMat) this.waterMat.color.copy(mix('#4fa3a8', '#c08d6d', '#12283c'));
  }

  // ---------- 地面 ----------
  ground() {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vW;
        float hh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        float nn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <color_fragment>', `
          float big = nn(vW/420.);
          float d = length(vW-vec2(100.,-150.)) + (big-.5)*900.;
          float rural = smoothstep(1500.,2500.,d);
          vec2 r = mat2(.966,.259,-.259,.966)*vW;
          vec2 cell = vec2(r.x/110., r.y/46.); vec2 id = floor(cell); vec2 f = fract(cell);
          float k = hh(id);
          vec3 field = k<.4?vec3(.27,.40,.15):k<.7?vec3(.33,.45,.17):k<.86?vec3(.42,.47,.20):k<.95?vec3(.21,.34,.14):vec3(.40,.35,.21);
          field = mix(field, vec3(.30,.41,.165), smoothstep(2200.,7000.,length(vW))*.75);
          field *= .88+.2*nn(vW/6.);
          float edge = step(f.x,.035)+step(f.y,.07); field = mix(field, vec3(.42,.42,.28), min(edge,1.)*.6);
          float yard = nn(vW/28.);
          vec3 town = mix(vec3(.52,.51,.45), vec3(.37,.45,.27), smoothstep(.42,.72,yard)*.85);
          town *= .92+.14*nn(vW/3.);
          diffuseColor.rgb = mix(town, field, rural);`);
    };
    const g = new THREE.PlaneGeometry(26000, 26000, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    this.scene.add(m);
  }

  flats() {
    const o = newOut(), c = new THREE.Color(), r = rng(5);
    for (const [farm, f] of this.city.fields) flatPoly(o, pairs(f), 0.06, c.set(farm ? '#9aa84a' : '#8fae5c').offsetHSL(0, 0, (r() - 0.5) * 0.06).clone());
    for (const [, f] of this.city.parks) flatPoly(o, pairs(f), 0.1, c.set('#6f9b45').offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.05).clone());
    for (const f of this.city.pitches) flatPoly(o, pairs(f), 0.42, c.set(r() < 0.5 ? '#3f8a6b' : '#b4643f').clone());
    // 河岸綠帶與石砌堤面
    for (const [w, , f] of this.city.rivers) {
      const p = pairs(f);
      if (w >= 10) { ribbon(o, p, w + 15, 0.13, c.set('#7fa650')); ribbon(o, p, w + 3.4, 0.16, c.set('#b7b2a2')); }
      else ribbon(o, p, w + 2, 0.13, c.set('#aaa594'));
    }
    const m = new THREE.Mesh(toGeo(o), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    this.scene.add(m);
  }

  roads() {
    const major = newOut(), minor = newOut(), c = new THREE.Color();
    const kit = new Kit();
    const COL = { 3: '#6d6f70', 4: '#8a8378', 5: '#c2a98a', 6: '#a4553f' };
    for (const [cls, w, , bridge, f] of this.city.roads) {
      const p = pairs(f);
      if (cls <= 2) {
        ribbon(minor, p, w + 3.6, 0.22, c.set('#a7a49a')); // 人行道
        ribbon(major, p, w, 0.3 + (2 - cls) * 0.015);
      } else ribbon(minor, p, w, cls === 6 ? 0.34 : 0.26, c.set(COL[cls]));
      if (bridge && cls <= 4) {
        // 橋梁欄杆：橘白相間
        for (let i = 1; i < p.length; i++) {
          const [ax, az] = p[i - 1], [bx, bz] = p[i];
          const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(-(bz - az), bx - ax);
          if (L < 3) continue;
          for (const s of [-1, 1]) {
            const ox = (-(bz - az) / L) * s * (w / 2 + 1.2), oz = ((bx - ax) / L) * s * (w / 2 + 1.2);
            kit.at((ax + bx) / 2 + ox, 0, (az + bz) / 2 + oz, ang);
            kit.box(L, 0.5, 0.7, '#e9e4d6', 0, 0.45, 0);
            kit.box(L, 0.22, 0.3, '#e2762b', 0, 1.6, 0);
            const n = Math.min(40, Math.round(L / 4));
            for (let k = 0; k <= n; k++) kit.box(0.4, 1.5, 0.4, '#f1ede2', -L / 2 + (L * k) / n, 0.95, 0);
          }
        }
      }
    }
    const tex = canvasTex(256, 256, (g) => {
      g.fillStyle = '#5a5d60'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
      g.fillStyle = '#e8e6dc'; g.fillRect(12, 0, 5, 256); g.fillRect(239, 0, 5, 256);
      g.fillStyle = '#f0c33c'; g.fillRect(122, 0, 4, 256); g.fillRect(130, 0, 4, 256);
      g.fillStyle = '#e8e6dc'; g.fillRect(66, 0, 5, 110); g.fillRect(185, 0, 5, 110);
    }, { repeat: true });
    const a = new THREE.Mesh(toGeo(major), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    const b = new THREE.Mesh(toGeo(minor), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    a.receiveShadow = b.receiveShadow = true;
    this.scene.add(a, b, kit.mesh());
  }

  // ---------- 水面（平面反射）----------
  water() {
    const o = newOut();
    for (const [w, , f] of this.city.rivers) ribbon(o, pairs(f), w, 0.2);
    for (const [, f] of this.city.water) flatPoly(o, pairs(f), 0.2);
    this.waterY = 0.2;
    if (this.q.reflect) {
      // Water 需要以自身 +Z 為法線的平面：在 XY 平面建模後再轉平
      const pos = [];
      for (let i = 0; i < o.pos.length; i += 3) pos.push(o.pos[i], -o.pos[i + 2], 0);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
      g.setIndex(o.idx);
      g.computeVertexNormals();
      const w = new Water(g, {
        textureWidth: this.q.reflect, textureHeight: this.q.reflect, waterNormals: this.waterNormals(),
        sunDirection: new V3(0, 1, 0), sunColor: 0xffffff, waterColor: 0x1f6a6b, distortionScale: 1.1, fog: true,
      });
      w.material.side = THREE.DoubleSide;
      // 未重繪反射時（高空或省電）改以天空色作為反射來源
      Object.assign(w.material.uniforms, { uSky: { value: new THREE.Color() }, uMirror: { value: 1 } });
      w.material.fragmentShader = w.material.fragmentShader.replace('uniform sampler2D mirrorSampler;', 'uniform sampler2D mirrorSampler; uniform vec3 uSky; uniform float uMirror;')
        .replace(/(vec3 reflectionSample = [^;]+;)/, '$1 reflectionSample = mix( uSky, reflectionSample, uMirror );');
      w.material.uniforms.size.value = 2.2;
      w.rotation.x = -Math.PI / 2;
      w.position.y = 0.2;
      // 高空時倒影難以辨識：相機過高則略過反射重繪以節省效能
      const render = w.onBeforeRender;
      w.onBeforeRender = (r, s, cam) => {
        const on = cam.position.y < 450 && !this.skipReflect && this.nearWater;
        w.material.uniforms.uMirror.value = on ? 1 - smooth(280, 450, cam.position.y) : 0;
        if (on && (this.turn = ((this.turn || 0) + 1) % 3) === 0) render.call(w, r, s, cam); // 每三幀更新一次反射
      };
      this.waterMat = w.material;
      this.waterMesh = w;
    } else {
      this.waterMat = new THREE.MeshPhongMaterial({ color: 0x4fa3a8, shininess: 90, specular: 0xffffff, side: THREE.DoubleSide });
      this.waterMesh = new THREE.Mesh(toGeo(o), this.waterMat);
    }
    this.scene.add(this.waterMesh);
  }

  waterNormals() {
    const N = 256, H = new Float32Array(N * N), r = rng(9);
    const waves = Array.from({ length: 26 }, () => { const k = 1 + Math.floor(r() * 7), m = Math.floor((r() - 0.5) * 14); return [k, m, r() * 6.28, 1 / Math.hypot(k, m)]; });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let h = 0;
      for (const [k, m, p, a] of waves) h += Math.sin(((x * k + y * m) / N) * 6.28318 + p) * a;
      H[y * N + x] = h;
    }
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (H[y * N + ((x + 1) % N)] - H[y * N + ((x + N - 1) % N)]) * 2.2;
      const dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * 2.2;
      const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (-dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, N, N);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }

  // ---------- 建築 ----------
  facade() {
    // 4×4 開間的立面圖樣；color 與 emissive 使用同一配置
    const r = rng(31), S = 128;
    const cells = Array.from({ length: 16 }, () => [r(), r(), r()]);
    const map = canvasTex(512, 512, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
      cells.forEach(([a, b], i) => {
        const x = (i % 4) * S, y = Math.floor(i / 4) * S;
        g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(x, y + S - 8, S, 8);
        g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(x, y, 3, S);
        const wx = x + 18, wy = y + 24, ww = S - 36, wh = 68;
        g.fillStyle = '#d9d9d2'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
        g.fillStyle = a < 0.5 ? '#4b5f6a' : '#5c6f72'; g.fillRect(wx, wy, ww, wh);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + ww * 0.6, wy); g.lineTo(wx, wy + wh * 0.8); g.fill();
        g.fillStyle = '#d9d9d2'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        if (b < 0.35) { g.strokeStyle = '#8b8f8d'; g.lineWidth = 2; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(wx + k * ww / 8, wy - 4); g.lineTo(wx + k * ww / 8, wy + wh + 6); g.stroke(); } }
        else if (b < 0.62) { g.fillStyle = '#c9c6ba'; g.fillRect(x + 6, wy + 40, S - 12, 34); g.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 0; k < 8; k++) g.fillRect(x + 12 + k * 14, wy + 46, 4, 22); }
        else if (b < 0.78) { g.fillStyle = '#e9e9e4'; g.fillRect(wx + ww - 32, wy + wh - 6, 30, 20); g.fillStyle = '#9a9c9a'; g.fillRect(wx + ww - 28, wy + wh - 2, 22, 12); }
      });
    }, { repeat: true });
    const em = canvasTex(512, 512, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
      cells.forEach(([a, , c], i) => {
        if (c > 0.52) return;
        const x = (i % 4) * S, y = Math.floor(i / 4) * S;
        g.fillStyle = a < 0.55 ? '#ffca7a' : a < 0.85 ? '#fff0cf' : '#bfe0ff';
        g.fillRect(x + 18, y + 24, S - 36, 68);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + S / 2 - 2, y + 24, 4, 68);
      });
    }, { repeat: true });
    // 一樓店面：4 種開間
    const cols = [['#c8442f', '#fff3d6'], ['#1d7a5f', '#ffffff'], ['#e8a21c', '#3a2a10'], ['#2d5f9a', '#ffffff']];
    const names = ['早餐店', '單車行', '小吃部', '書　局'];
    const drawShop = (g, glow) => {
      g.fillStyle = glow ? '#000' : '#cfc9bb'; g.fillRect(0, 0, 1024, 256);
      cols.forEach(([bg, fg], i) => {
        const x = i * 256;
        if (!glow) { g.fillStyle = '#3a3c3b'; g.fillRect(x + 14, 78, 228, 178); }
        g.fillStyle = glow ? '#c98a45' : '#87603c'; g.fillRect(x + 24, 92, 100, 164);
        g.fillStyle = glow ? '#e6b877' : '#6f7d7c'; g.fillRect(x + 132, 92, 100, 120);
        g.fillStyle = bg; g.fillRect(x + 8, 18, 240, 54);
        g.fillStyle = fg; g.font = '700 40px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.fillText(names[i], x + 128, 60);
        if (!glow) { g.fillStyle = '#b9b3a4'; g.fillRect(x, 0, 12, 256); }
      });
    };
    const shop = canvasTex(1024, 256, (g) => drawShop(g, false), { repeat: true });
    const shopE = canvasTex(1024, 256, (g) => drawShop(g, true), { repeat: true });
    return { map, em, shop, shopE };
  }

  buildings() {
    const { map, em, shop, shopE } = this.facade();
    const wallMat = new THREE.MeshLambertMaterial({ map, vertexColors: true, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 0, side: THREE.DoubleSide });
    const shopMat = new THREE.MeshLambertMaterial({ map: shop, emissive: 0xffffff, emissiveMap: shopE, emissiveIntensity: 0, side: THREE.DoubleSide });
    const roofMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.nightMats.push({ mat: wallMat, day: 0, night: 0.85 }, { mat: shopMat, day: 0, night: 0.9 });
    const TINT = ['#e6dfd0', '#d9cfbd', '#cfc8ba', '#e9e6de', '#c9b49c', '#d8bfae', '#bfc6c4', '#e0d3b4', '#c7a78d', '#d5d9d6'];
    const ROOF = ['#9b978c', '#a8a397', '#8d8a82', '#9c5a48', '#94503f', '#5f8275', '#647d96', '#b3afa3', '#a19d92', '#bbb6a8'];
    const chunks = new Map();
    const chunk = (x, z) => {
      const k = `${Math.floor(x / 1100)},${Math.floor(z / 1100)}`;
      if (!chunks.has(k)) chunks.set(k, { wall: newOut(), shop: newOut(), roof: newOut() });
      return chunks.get(k);
    };
    const c = new THREE.Color(), r = rng(77);
    const wall = (o, a, b, y0, y1, u0, v0, uk, vk, col) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), i = o.pos.length / 3;
      const u1 = u0 + Math.max(1, Math.round(L * uk * 4)) / 4;
      o.pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
      o.uv.push(u0, v0, u1, v0, u1, v0 + (y1 - y0) * vk, u0, v0 + (y1 - y0) * vk);
      if (col) for (let k = 0; k < 4; k++) o.col.push(col.r, col.g, col.b);
      o.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    const extrude = (pts, floors, seed, front) => {
      // 統一為由上往下看逆時針，使外牆法線朝外
      const area = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      if (area > 0) { pts = pts.slice().reverse(); if (front >= 0) front = (pts.length * 2 - 2 - front) % pts.length; }
      const o = chunk(pts[0][0], pts[0][1]);
      const g0 = 3.6, h = g0 + Math.max(0, floors - 1) * 3.2;
      const col = c.set(TINT[seed % TINT.length]).offsetHSL(0, 0, ((seed * 7) % 10) / 100 - 0.05).clone();
      const u0 = (seed % 4) / 4, v0 = ((seed >> 2) % 4) / 4;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        if (front === i) wall(o.shop, p, q, 0, g0, u0, 0, 1 / 18, 1 / g0);
        else wall(o.wall, p, q, 0, g0, u0, v0, 1 / 14, 1 / (4 * g0), col);
        if (h > g0) wall(o.wall, p, q, g0, h, u0, v0, 1 / 14, 1 / 12.8, col);
        wall(o.roof, p, q, h, h + 0.9, 0, 0, 1, 1, c.copy(col).multiplyScalar(0.85));
      });
      flatPoly(o.roof, pts, h + 0.05, c.set(ROOF[(seed * 5) % ROOF.length]).clone());
      return h;
    };
    const tanks = [], sheds = [], signs = [], kitV = new Kit();
    for (const [kind, lv, f] of this.city.buildings) {
      const p = pairs(f), seed = Math.floor(r() * 64);
      if (kind === 1) { this.japanese(kitV, p, r); continue; }
      const h = extrude(p, lv, seed, -1);
      if (r() < 0.5) { const m = p.reduce((a, v) => [a[0] + v[0] / p.length, a[1] + v[1] / p.length], [0, 0]); tanks.push([m[0], h, m[1]]); }
    }
    const F = this.city.fill;
    for (let i = 0; i < F.length; i += 7) {
      const x = F[i] / 10, z = F[i + 1] / 10, w = F[i + 2] / 20, d = F[i + 3] / 20, lv = F[i + 4], a = F[i + 5] / 1000, s = F[i + 6];
      const cs = Math.cos(a), sn = Math.sin(a), T = (u, v) => [x + u * cs + v * sn, z - u * sn + v * cs];
      // 前側（-v）面向道路
      const h = extrude([T(-w, -d), T(w, -d), T(w, d), T(-w, d)], lv, s, 0);
      if (s % 3) tanks.push([...T(w * 0.45, d * 0.4)].toSpliced(1, 0, h));
      if (s % 5 === 1 && w > 5) sheds.push([...T(-w * 0.3, d * 0.2)].toSpliced(1, 0, h).concat(a, s));
      if (s % 4 === 0 && lv > 2) signs.push([...T(w * 0.7 - (s % 7), -d - 0.8)].toSpliced(1, 0, 6 + (s % 3)).concat(a, s));
    }
    for (const o of chunks.values())
      for (const [k, mat] of [['wall', wallMat], ['shop', shopMat], ['roof', roofMat]]) {
        if (!o[k].idx.length) continue;
        const m = new THREE.Mesh(toGeo(o[k]), mat);
        m.castShadow = k !== 'shop'; m.receiveShadow = true;
        this.scene.add(m);
      }
    this.scene.add(kitV.mesh());
    // 屋頂水塔、鐵皮加蓋與直立招牌
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new V3(0, 1, 0);
    const inst = (geo, mat, list, fn, shadow) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => fn(im, t, i));
      im.castShadow = shadow; im.layers.set(1); this.small.push(im); // 小物件不進入水面反射
      this.scene.add(im);
    };
    const tk = new Kit();
    tk.cyl(0.9, 1.0, 2.6, '#cfd5d6', 0, 1.9, 0, 7);
    inst(tk.geo(), sharedLambert, tanks, (im, t, i) => im.setMatrixAt(i, M.makeTranslation(t[0], t[1], t[2])), false);
    inst(new THREE.BoxGeometry(6, 2.6, 5), new THREE.MeshLambertMaterial(), sheds, (im, t, i) => {
      im.setMatrixAt(i, M.compose(new V3(t[0], t[1] + 1.3, t[2]), Q.setFromAxisAngle(up, t[3]), new V3(1, 1, 1)));
      im.setColorAt(i, c.set(['#a5432f', '#4f7f6c', '#54769b', '#b9b5aa'][t[4] % 4]));
    }, true);
    const signMat = new THREE.MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0 });
    signMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;'); };
    this.nightMats.push({ mat: signMat, day: 0, night: 1.3 });
    inst(new THREE.BoxGeometry(0.35, 4, 1.4), signMat, signs, (im, t, i) => {
      im.setMatrixAt(i, M.compose(new V3(t[0], t[1], t[2]), Q.setFromAxisAngle(up, t[3]), new V3(1, 1, 1)));
      im.setColorAt(i, c.set(['#d23b2b', '#f0b429', '#1f8f6a', '#2f6fb5', '#f2efe6', '#e2762b'][t[4] % 6]));
    }, false);
  }

  // 日式宿舍：木板牆、黑瓦四坡頂、圍籬
  japanese(kit, p, r) {
    let best = 0, ang = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); } });
    const cs = Math.cos(ang), sn = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of p) { const u = x * cs - z * sn, v = x * sn + z * cs; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const w = u1 - u0, d = v1 - v0, u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    kit.at(u * cs + v * sn, 0, -u * sn + v * cs, ang);
    const wood = ['#8a6a4c', '#7a5b42', '#cfc4ab'][Math.floor(r() * 3)];
    kit.box(w - 1.4, 0.6, d - 1.4, '#a9a294', 0, 0.3, 0);
    kit.box(w - 1.6, 2.9, d - 1.6, wood, 0, 2.0, 0);
    kit.box(w - 1.4, 0.18, d - 1.4, '#e9e1cd', 0, 2.95, 0);
    const n = Math.max(2, Math.floor(w / 3.4));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) kit.box(1.9, 1.5, 0.15, i % 2 ? '#f3ecd8' : '#51606a', -w / 2 + (w * (i + 0.5)) / n, 2.0, s * (d / 2 - 0.75));
    const roofC = ['#3c4145', '#474b4d', '#54504b'][Math.floor(r() * 3)];
    kit.hip(w + 1.4, d + 1.4, Math.min(w, d) * 0.3 + 0.6, roofC, 0, 3.4, 0);
    kit.box(Math.abs(w - d) * 0.6 + 2, 0.35, 0.6, '#2f3336', 0, 3.4 + Math.min(w, d) * 0.3 + 0.6, 0, 0, w >= d ? 0 : Math.PI / 2);
    kit.box(3, 0.25, 2, roofC, w * 0.18, 3.1, d / 2 + 0.6);
  }

  // ---------- 樹木 ----------
  trees() {
    const T = this.city.trees, r = rng(12), keep = this.q.trees;
    const broad = new Kit();
    broad.cyl(0.28, 0.5, 3.4, '#6b553f', 0, 1.7, 0, 5);
    const blob = new THREE.IcosahedronGeometry(2.9, 1);
    const pa = blob.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), k = 1 + 0.16 * Math.sin(x * 2.1 + z * 1.7) * Math.cos(y * 2.3);
      pa.setXYZ(i, x * k, y * k * 0.82, z * k);
    }
    blob.computeVertexNormals();
    broad.add(blob, '#ffffff', 0, 5.2, 0);
    const palm = new Kit();
    palm.cyl(0.2, 0.42, 9, '#b9ae98', 0, 4.5, 0, 6); palm.cyl(0.26, 0.24, 1.6, '#86a35a', 0, 9.5, 0, 6);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283, g = new THREE.BufferGeometry(), up = i % 2 ? 0.5 : 1.2;
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1.8, up, -0.55, 1.8, up, 0.55, 1.8, up, -0.55, 4, -0.7, 0, 1.8, up, 0.55], 3));
      g.computeVertexNormals();
      palm.add(g, '#5d8a3c', 0, 10.2, 0, 0, a);
    }
    // 樹冠以實例色著色，樹幹不受影響
    const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const sway = (s) => {
      s.uniforms.time = this.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          float sw = sin(time*1.1 + instanceMatrix[3][0]*.13 + instanceMatrix[3][2]*.17);
          transformed.x += sw * .018 * position.y; transformed.z += sw * .01 * position.y;
          #endif`);
    };
    treeMat.onBeforeCompile = sway;
    const groups = new Map();
    for (let i = 0; i < T.length; i += 3) {
      if (r() > keep) continue;
      const x = T[i] / 10, z = T[i + 1] / 10, isPalm = T[i + 2] === 10 || T[i + 2] === 9;
      const k = `${isPalm ? 'p' : 'b'}${Math.floor((x + 3300) / 1600)},${Math.floor((z + 3000) / 1600)}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push([x, z]);
    }
    const gb = broad.geo(), gp = palm.geo(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new V3(0, 1, 0), c = new THREE.Color();
    for (const [k, list] of groups) {
      const p = k[0] === 'p', im = new THREE.InstancedMesh(p ? gp : gb, treeMat, list.length);
      list.forEach(([x, z], i) => {
        const s = 0.8 + r() * 0.75;
        im.setMatrixAt(i, M.compose(new V3(x, 0, z), Q.setFromAxisAngle(up, r() * 6.28), new V3(s, s * (0.9 + r() * 0.3), s)));
        im.setColorAt(i, p ? c.set('#ffffff') : c.set(['#5f8f3f', '#4e8038', '#76a04a', '#3f7236', '#88a84c'][Math.floor(r() * 5)]));
      });
      im.castShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    }
  }

  // ---------- 鐵路高架與列車 ----------
  railway() {
    const segs = this.city.rail.map(pairs);
    const deck = newOut(), c = new THREE.Color(), kit = new Kit();
    for (const p of segs) {
      ribbon(deck, p, 7, 0, c.set('#b7b4aa'), railHeight);
      ribbon(deck, p, 1.9, 0.12, c.set('#7a7066'), railHeight);
      for (const off of [-3.4, 3.4]) {
        // 護欄（垂直面）
        for (let i = 1; i < p.length; i++) {
          const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az) || 1;
          const nx = (-(bz - az) / L) * off, nz = ((bx - ax) / L) * off, k = deck.pos.length / 3, ya = railHeight(ax), yb = railHeight(bx);
          deck.pos.push(ax + nx, ya - 1.5, az + nz, bx + nx, yb - 1.5, bz + nz, bx + nx, yb + 1, bz + nz, ax + nx, ya + 1, az + nz);
          for (let q = 0; q < 4; q++) { deck.uv.push(0, 0); deck.col.push(0.72, 0.71, 0.66); }
          deck.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
        }
      }
      let acc = 0;
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az), a = Math.atan2(-(bz - az), bx - ax);
        while (acc < L) {
          const x = ax + ((bx - ax) * acc) / L, z = az + ((bz - az) * acc) / L, h = railHeight(x);
          if (h > 4) { kit.at(x, 0, z, a); kit.box(1.8, h - 1, 2.6, '#aaa79c', 0, (h - 1) / 2, 0); kit.box(2.2, 1, 5.6, '#b7b4aa', 0, h - 1, 0); }
          acc += 28;
        }
        acc -= L;
      }
    }
    const m = new THREE.Mesh(toGeo(deck), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m, kit.mesh());
    // 串接主線：由最西端開始逐段銜接
    const left = segs.map((s) => (s[0][0] > s.at(-1)[0] ? s.slice().reverse() : s));
    left.sort((a, b) => a[0][0] - b[0][0]);
    let path = left.shift().slice();
    for (;;) {
      const e = path.at(-1);
      const i = left.findIndex((s) => Math.hypot(s[0][0] - e[0], s[0][1] - e[1]) < 1.5);
      if (i < 0) break;
      path = path.concat(left.splice(i, 1)[0].slice(1));
    }
    this.railPath = new Path(path);
    this.trainCars = [];
    const car = (head) => {
      const k = new Kit();
      k.box(19, 3.1, 3, '#f2f2ee', 0, 2.3, 0); k.box(19.05, 0.9, 3.06, '#22282c', 0, 2.8, 0);
      k.box(19.05, 0.25, 3.08, '#c8102e', 0, 1.35, 0); k.box(18, 0.5, 2.4, '#8b8f91', 0, 4.0, 0); k.box(16, 0.8, 2, '#33383b', 0, 0.5, 0);
      if (head) k.add(new THREE.SphereGeometry(1.55, 10, 8), '#22282c', head * 9.4, 2.2, 0);
      return k.mesh();
    };
    for (let i = 0; i < 8; i++) { const m2 = car(i === 0 ? 1 : i === 7 ? -1 : 0); this.scene.add(m2); this.trainCars.push(m2); }
  }

  updateTrain(t) {
    // 每 150 秒一個循環：進站停靠後離開
    const L = this.railPath.length, stop = this.railPath.nearest(-370, 176) + 80;
    const k = (t % 150) / 150;
    let s;
    if (k < 0.38) s = lerp(0, stop, 1 - Math.pow(1 - k / 0.38, 2));
    else if (k < 0.55) s = stop;
    else s = lerp(stop, L + 200, Math.pow((k - 0.55) / 0.45, 2));
    this.trainCars.forEach((c, i) => {
      const d = s - i * 19.6;
      c.visible = d > 5 && d < L - 5;
      if (!c.visible) return;
      const p = this.railPath.at(d);
      c.position.set(p.x, railHeight(p.x), p.z);
      c.rotation.y = p.a;
    });
  }

  // ---------- 東方山脈 ----------
  mountains() {
    const layers = [[9200, 1150, '#5f7f86', 3], [8000, 620, '#5b8069', 11], [7000, 260, '#5d8558', 23]];
    for (const [dist, height, col, sd] of layers) {
      const N = 140, o = newOut(), r = rng(sd), ph = Array.from({ length: 6 }, () => r() * 6.28), c = new THREE.Color(col);
      for (let i = 0; i <= N; i++) {
        const t = i / N, ang = lerp(-1.05, 1.0, t); // 以東方為中心
        const env = Math.pow(Math.sin(t * Math.PI), 0.6);
        let h = 0.55 + 0.2 * Math.sin(t * 9 + ph[0]) + 0.13 * Math.sin(t * 21 + ph[1]) + 0.08 * Math.sin(t * 47 + ph[2]) + 0.05 * Math.sin(t * 95 + ph[3]);
        h += 0.42 * Math.exp(-Math.pow((t - 0.5) / 0.055, 2)); // 主峰
        const y = Math.max(20, h * env * height), x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
        o.pos.push(x, -20, z, x * 1.08, y, z * 1.08, x * 1.35, -20, z * 1.35);
        const k = 0.86 + 0.24 * Math.sin(t * 160 + ph[4]);
        o.col.push(c.r * 0.95, c.g, c.b * 0.9, c.r * k * 1.1, c.g * k * 1.1, c.b * k * 1.1, c.r, c.g, c.b);
        o.uv.push(0, 0, 0, 1, 0, 2);
        if (i) { const b = i * 3; o.idx.push(b - 3, b - 2, b, b, b - 2, b + 1, b - 2, b - 1, b + 1, b + 1, b - 1, b + 2); }
      }
      this.scene.add(new THREE.Mesh(toGeo(o), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    }
  }

  // ---------- 路燈 ----------
  lamps() {
    const pos = [];
    for (const [cls, w, , , f] of this.city.roads) {
      if (cls > 3) continue;
      const p = pairs(f), gap = cls <= 2 ? 34 : 62;
      let acc = 10, side = 1;
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az);
        while (acc < L) {
          const s = side * (w / 2 + 0.6);
          pos.push(ax + ((bx - ax) * acc) / L - ((bz - az) / L) * s, 7, az + ((bz - az) * acc) / L + ((bx - ax) / L) * s);
          side = -side; acc += gap;
        }
        acc -= L;
      }
    }
    this.glowTex = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.75)'); gr.addColorStop(0.5, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ map: this.glowTex, color: 0xffc987, size: 15, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    this.scene.add(new THREE.Points(g, m));
    this.nightMats.push({ mat: m, day: 0, night: 0.75, prop: 'opacity' });
    // 燈桿：僅主要道路
    const pole = new Kit().cyl(0.09, 0.14, 7, '#8d9293', 0, 3.5, 0, 5).geo();
    const n = Math.min(pos.length / 3, this.q.lamps), im = new THREE.InstancedMesh(pole, sharedLambert, n), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) im.setMatrixAt(i, M.makeTranslation(pos[i * 3], 0, pos[i * 3 + 2]));
    im.layers.set(1); this.small.push(im);
    this.scene.add(im);
  }

  update(dt, t, focus, dist, camY) {
    this.uTime.value = t;
    for (const m of this.small) m.visible = camY < 520;
    // 陰影隔幀更新，降低內顯負擔
    this.renderer.shadowMap.autoUpdate = false;
    if ((this.sh = !this.sh)) this.renderer.shadowMap.needsUpdate = true;
    if (this.waterMat.uniforms?.time) this.waterMat.uniforms.time.value = t * 0.35;
    this.updateTrain(t);
    if (this.sun.castShadow) {
      const R = clamp(dist * 0.85, 60, 1500), cam = this.sun.shadow.camera;
      if (Math.abs(cam.right - R) > R * 0.08) { cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 10; cam.far = R * 4 + 1500; cam.updateProjectionMatrix(); this.sun.shadow.normalBias = clamp(R / 500, 0.15, 2.4); }
      // 對齊陰影貼圖像素，避免移動時閃爍
      const px = (R * 2) / this.sun.shadow.mapSize.x * 8;
      this.sun.target.position.set(Math.round(focus.x / px) * px, 0, Math.round(focus.z / px) * px);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, R * 2 + 600);
    } else { this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(this.sunDir, 1000); }
  }
}

// 折線路徑：依距離取點與朝向
export class Path {
  constructor(pts) {
    this.pts = pts; this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.length = this.cum.at(-1);
  }
  at(d) {
    d = clamp(d, 0, this.length);
    let lo = 0, hi = this.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= d) lo = m; else hi = m; }
    const a = this.pts[lo], b = this.pts[hi], L = this.cum[hi] - this.cum[lo] || 1, t = (d - this.cum[lo]) / L;
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, a: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), i: lo };
  }
  nearest(x, z) {
    let best = 1e9, s = 0;
    this.pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < best) { best = d; s = this.cum[i]; } });
    return s;
  }
}
