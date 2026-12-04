import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBicycle } from './bicycle.js';
import { createPelican } from './pelican.js';
import { createCoast } from './coast.js';
import { WHEEL_RADIUS, GEAR_RATIO, BASE_SPEED_MPS } from './rig.js';
import { createAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const view = $('viewport'),
  stage = $('stage'),
  shell = $('ride-shell');
const audio = createAudio();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const setIcon = (button, name) => button.querySelector('use').setAttribute('href', '#i-' + name);
let running = !reducedMotion,
  speed = 1,
  soundOn = false,
  timer;
const guide = $('guide');
$('help').onclick = () => guide.showModal();
$('close').onclick = $('guide-done').onclick = () => guide.close();
guide.onclick = (e) => {
  if (
    e.target === guide &&
    (e.clientX < guide.getBoundingClientRect().left ||
      e.clientX > guide.getBoundingClientRect().right ||
      e.clientY < guide.getBoundingClientRect().top ||
      e.clientY > guide.getBoundingClientRect().bottom)
  )
    guide.close();
};

function message(text, delay = 1500) {
  const el = $('scene-message');
  clearTimeout(timer);
  el.textContent = text;
  el.hidden = false;
  if (delay)
    timer = setTimeout(() => {
      el.hidden = true;
    }, delay);
}
async function ring() {
  try {
    const played = await audio.bell();
    message(played ? '叮铃！' : '车铃音频暂时不可用', played ? 650 : 1500);
  } catch {
    message('车铃音频暂时不可用');
  }
}
$('sound').onclick = async () => {
  const b = $('sound');
  b.disabled = true;
  try {
    soundOn = await audio.setAmbient(!soundOn);
    setIcon(b, soundOn ? 'sound' : 'mute');
    b.setAttribute('aria-pressed', soundOn);
    b.title = soundOn ? '关闭环境音' : '开启环境音';
  } catch {
    message('浏览器暂时无法播放环境音');
  } finally {
    b.disabled = false;
  }
};
function setRunning(on) {
  running = on;
  const label = on ? '暂停骑行' : '继续骑行';
  $('ride-label').textContent = label;
  $('live-text').textContent = on ? '骑行中' : '已暂停';
  $('ride').setAttribute('aria-label', label);
  $('ride').setAttribute('aria-pressed', on);
  document.querySelector('.live').classList.toggle('paused', !on);
  setIcon($('ride'), on ? 'pause' : 'play');
  audio.setRunning(on);
}
$('ride').onclick = () => setRunning(!running);
$('speed').oninput = () => {
  speed = Number($('speed').value);
  $('speed-value').textContent = speed.toFixed(1) + '×';
  $('speed').setAttribute('aria-valuetext', speed.toFixed(1) + ' 倍');
  $('speed').style.setProperty('--progress', ((speed - 0.5) / 1.5) * 100 + '%');
};
function syncExpand() {
  const expanded = Boolean(document.fullscreenElement) || shell.classList.contains('expanded');
  setIcon($('expand'), expanded ? 'contract' : 'expand');
  $('expand').setAttribute('aria-label', expanded ? '退出展开' : '展开场景');
  $('expand').title = expanded ? '退出展开' : '展开场景';
}
$('expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (shell.classList.contains('expanded')) shell.classList.remove('expanded');
    else if (shell.requestFullscreen) await shell.requestFullscreen();
    else shell.classList.add('expanded');
  } catch {
    shell.classList.toggle('expanded');
  }
  syncExpand();
};
document.addEventListener('fullscreenchange', syncExpand);

function startScene() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  view.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xdfede4, 28, 125);
  function makeReflection() {
    const studio = new RoomEnvironment(),
      pmrem = new THREE.PMREMGenerator(renderer);
    const reflection = pmrem.fromScene(studio, 0.035);
    studio.dispose();
    pmrem.dispose();
    scene.environment = reflection.texture;
    return reflection;
  }
  let reflection = makeReflection();
  scene.environmentIntensity = 0.22;
  let dirty = true;
  const skyUniforms = {
    zenith: { value: new THREE.Color('#82c4d9') },
    horizon: { value: new THREE.Color('#dfede4') },
    sun: { value: new THREE.Color('#fff2c3') },
    sunDir: { value: new THREE.Vector3(-0.94, 0.082, -1).normalize() },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(120, 40, 20),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 dir;
    uniform vec3 zenith,horizon,sun,sunDir;
    void main(){
      vec3 d=normalize(dir);
      float h=smoothstep(-.07,.185,d.y);
      vec3 col=mix(horizon,zenith,h);
      float s=clamp(dot(d,sunDir),0.,1.);
      col=mix(col,sun,pow(s,57.)*.16);
      col=mix(col,sun,smoothstep(.99967,.99972,s));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xf1f8ff, 0xecdfc5, 1.36);
  const sun = new THREE.DirectionalLight(0xfff3db, 1.98);
  sun.position.set(-4.5, 8, 4.4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 0.3, far: 23 });
  sun.shadow.radius = 3.0;
  sun.shadow.intensity = 0.84;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.00012;
  const rim = new THREE.DirectionalLight(0xfff5db, 0.68);
  rim.position.set(1.2, 4, -5);
  scene.add(hemi, sun, rim);
  const cyclist = createPelican(),
    bike = createBicycle(),
    coast = createCoast();
  scene.add(coast.group, bike.group, cyclist.group);
  // Broad contact occlusion complements the fine cast shadows from spokes and feathers.
  const shadeCanvas = document.createElement('canvas');
  shadeCanvas.width = shadeCanvas.height = 128;
  const brush = shadeCanvas.getContext('2d'),
    gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(55,57,40,.30)');
  gradient.addColorStop(0.48, 'rgba(57,61,43,.16)');
  gradient.addColorStop(1, 'rgba(57,61,43,0)');
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, 128, 128);
  const shadeMap = new THREE.CanvasTexture(shadeCanvas);
  shadeMap.colorSpace = THREE.SRGBColorSpace;
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(4.15, 1.11),
    new THREE.MeshBasicMaterial({ map: shadeMap, transparent: true, depthWrite: false }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.set(0.04, 0.005, -0.03);
  scene.add(shade);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.055, 160);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minPolarAngle = 0.19;
  controls.maxPolarAngle = Math.PI / 2 + 0.028;
  controls.minDistance = 3.1;
  controls.maxDistance = 15;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.8;
  const poses = {
    cruise: { target: [0.02, 1.77, 0], offset: [3.3, 1.42, 8.32] },
    profile: { target: [0.03, 1.74, 0], offset: [0.04, 0.66, 8.8] },
    portrait: { target: [0.24, 2.85, 0], offset: [1.37, 0.42, 4.64] },
  };
  let preset = 'cruise',
    transition = null,
    interacting = false;
  function setView(name, instant = false) {
    const p = poses[name];
    if (!p) return;
    preset = name;
    $('view').value = name;
    const target = new THREE.Vector3(...p.target);
    const offset = new THREE.Vector3(...p.offset);
    const fit = Math.max(1, (name === 'portrait' ? 0.8 : 0.84) / camera.aspect);
    offset.multiplyScalar(fit);
    const end = offset.add(target);
    // Flush any residual orbit damping before a camera preset takes ownership.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    if (instant || reducedMotion) {
      transition = null;
      controls.target.copy(target);
      camera.position.copy(end);
      controls.update();
    } else
      transition = {
        start: performance.now(),
        from: camera.position.clone(),
        at: controls.target.clone(),
        end,
        target,
      };
  }
  $('view').onchange = () => setView($('view').value);
  controls.addEventListener('start', () => {
    interacting = true;
    transition = null;
  });
  controls.addEventListener('end', () => {
    interacting = false;
  });
  controls.addEventListener('change', () => {
    dirty = true;
    $('needle').setAttribute(
      'transform',
      'rotate(' + (-controls.getAzimuthalAngle() * 180) / Math.PI + ' 26 26)',
    );
    if (interacting) {
      preset = 'free';
      $('view').value = 'free';
    }
  });
  function resize() {
    dirty = true;
    const w = Math.max(view.clientWidth, 1),
      h = Math.max(view.clientHeight, 1);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.8));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (preset !== 'free') setView(preset, true);
  }
  new ResizeObserver(resize).observe(view);
  resize();
  function setMood(name) {
    dirty = true;
    const dusk = name === 'sunset';
    skyUniforms.zenith.value.set(dusk ? '#c49dab' : '#82c4d9');
    skyUniforms.horizon.value.set(dusk ? '#ffe0b9' : '#dfede4');
    skyUniforms.sun.value.set(dusk ? '#fff0b5' : '#fff2c3');
    skyUniforms.sunDir.value.set(-0.94, dusk ? 0.031 : 0.082, -1).normalize();
    scene.fog.color.set(dusk ? '#ffe0b9' : '#dfede4');
    hemi.color.set(dusk ? '#f7e4e0' : '#f1f8ff');
    hemi.groundColor.set(dusk ? '#c5a49b' : '#ecdfc5');
    hemi.intensity = dusk ? 1.18 : 1.36;
    sun.color.set(dusk ? '#ffca93' : '#fff3db');
    sun.position.set(dusk ? -6.5 : -4.5, dusk ? 4.7 : 8, 4.4);
    rim.color.set(dusk ? '#ffd69d' : '#fff5db');
    coast.setMood(name);
    document
      .querySelectorAll('[data-mood]')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.mood === name));
  }
  document.querySelectorAll('[data-mood]').forEach((b) => (b.onclick = () => setMood(b.dataset.mood)));
  let press = null;
  const ray = new THREE.Raycaster();
  view.addEventListener('pointerdown', (e) => {
    if (e.isPrimary) press = { x: e.clientX, y: e.clientY };
    else press = null;
  });
  view.addEventListener('pointercancel', () => {
    press = null;
  });
  view.addEventListener('pointerup', (e) => {
    if (!press || e.button !== 0 || Math.hypot(press.x - e.clientX, press.y - e.clientY) > 5) {
      press = null;
      return;
    }
    press = null;
    const rect = view.getBoundingClientRect();
    ray.setFromCamera(
      {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: 1 - ((e.clientY - rect.top) / rect.height) * 2,
      },
      camera,
    );
    if (ray.intersectObjects([cyclist.group, bike.group], true).length) ring();
  });
  window.addEventListener('keydown', (e) => {
    if (guide.open || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && shell.classList.contains('expanded')) {
      shell.classList.remove('expanded');
      syncExpand();
      return;
    }
    if (
      e.target.closest('input,select,textarea,button') &&
      (e.code === 'Space' || e.key.startsWith('Arrow'))
    )
      return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) setRunning(!running);
    } else if (e.code === 'KeyR' && !e.repeat) setView('cruise');
    else if (e.code === 'KeyB' && !e.repeat) ring();
    else if (e.target === view && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      transition = null;
      interacting = true;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        controls.rotateLeft(e.key === 'ArrowLeft' ? 0.043 : -0.043);
      else controls.rotateUp(e.key === 'ArrowUp' ? 0.043 : -0.043);
      interacting = false;
    }
  });
  let travel = 0,
    time = 0,
    angle = 0.6,
    lastFrame = 0,
    lastDistance = '';
  cyclist.update(angle, time);
  bike.update(angle, travel);
  coast.update(travel, time);
  function frame(now) {
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.075) : 0;
    lastFrame = now;
    if (running) {
      const advance = dt * speed;
      time += advance;
      // A fixed gear ratio couples pedal cadence, wheel rotation and road travel.
      const meters = advance * BASE_SPEED_MPS;
      travel += meters;
      angle -= meters / (WHEEL_RADIUS * GEAR_RATIO);
      cyclist.update(angle, time);
      bike.update(angle, travel);
      coast.update(travel, time);
      dirty = true;
    }
    const reading = (travel / 1000).toFixed(2);
    if (reading !== lastDistance) {
      $('distance').textContent = reading;
      lastDistance = reading;
    }
    if (transition) {
      const f = Math.min(1, (now - transition.start) / 580),
        k = f * f * (3 - 2 * f);
      camera.position.lerpVectors(transition.from, transition.end, k);
      controls.target.lerpVectors(transition.at, transition.target, k);
      if (f === 1) transition = null;
    }
    controls.update();
    if (dirty) {
      sky.position.copy(camera.position);
      renderer.render(scene, camera);
      dirty = false;
    }
  }
  let contextLost = false;
  function lifecycle() {
    renderer.setAnimationLoop(document.hidden || contextLost ? null : frame);
    lastFrame = 0;
    audio.setRunning(running && !document.hidden);
  }
  document.addEventListener('visibilitychange', lifecycle);
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    lifecycle();
    message('正在恢复三维画面…', 0);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    reflection.dispose();
    reflection = makeReflection();
    dirty = true;
    contextLost = false;
    $('scene-message').hidden = true;
    lifecycle();
  });
  setRunning(running);
  setMood('day');
  lifecycle();
}
try {
  startScene();
} catch (error) {
  console.error(error);
  setRunning(false);
  $('live-text').textContent = '场景未加载';
  message('三维场景需要 WebGL 2。请在启用硬件加速的浏览器中重新打开。', 0);
  const retry = document.createElement('button');
  retry.textContent = '重新加载';
  retry.onclick = () => location.reload();
  $('scene-message').append(retry);
  for (const el of [$('ride'), $('speed'), $('view'), ...document.querySelectorAll('[data-mood]')])
    el.disabled = true;
}
