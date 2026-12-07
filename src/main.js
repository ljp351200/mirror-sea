import * as THREE from 'three';
import { createAtmosphere } from './atmosphere.js';
import { createDust } from './dust.js';
import { createNavigation } from './navigation.js';
import { createRelic } from './relic.js';
import { createSea } from './sea.js';
import './style.css';

function seededRandom(initial) {
  let seed = initial;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function start() {
  const stage = document.querySelector('#stage');
  const status = document.querySelector('#status');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!context) {
    status.hidden = true;
    const error = document.createElement('p');
    error.className = 'error';
    error.textContent = '当前浏览器无法启用 WebGL 2，镜海无法实时渲染。';
    stage.append(error);
    return;
  }

  stage.append(canvas);
  const controls = new AbortController();
  const { signal } = controls;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(41, 1, .14, 600);
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setClearColor(0x15252e);

  const random = seededRandom(194061);
  const atmosphere = createAtmosphere(scene, random);
  const relic = createRelic(scene, random);
  const hdrReflection = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const sea = createSea(scene, hdrReflection);
  const dust = createDust(scene, random);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let elapsed = 0;
  let previous = 0;
  let average = 16.7;
  let quality = 1;
  let lastAdjustment = 0;
  let baseRatio = 1;
  let deviceRatio = 1;
  let width = 1;
  let height = 1;
  let lost = false;
  let disposed = false;
  const navigation = createNavigation(stage, camera, (point, strength) => {
    sea.splash(point, elapsed, strength);
    dust.splash(point, elapsed, strength);
  }, signal);

  function resolution() {
    const ratio = Math.max(.65, baseRatio * quality);
    renderer.setDrawingBufferSize(width, height, ratio);
    sea.resize(width, height, ratio);
    atmosphere.resize(ratio);
    dust.resize(ratio);
  }

  function resize() {
    width = Math.max(stage.clientWidth, 1);
    height = Math.max(stage.clientHeight, 1);
    deviceRatio = window.devicePixelRatio || 1;
    baseRatio = Math.min(deviceRatio, 1.65, Math.sqrt(2200000 / (width * height)));
    navigation.resize(width, height);
    resolution();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  window.addEventListener('resize', resize, { passive: true, signal });
  const reset = document.querySelector('#reset');
  const fullscreen = document.querySelector('#fullscreen');
  const setStatus = text => { status.lastChild.nodeValue = text; };
  reset.addEventListener('click', navigation.reset, { signal });

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setStatus('全屏暂不可用');
    }
  }

  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.setAttribute('aria-pressed', 'false');
  fullscreen.addEventListener('click', toggleFullscreen, { signal });
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen.setAttribute('aria-label', active ? '退出全屏' : '全屏');
    fullscreen.setAttribute('title', active ? '退出全屏 (F)' : '全屏 (F)');
    fullscreen.setAttribute('aria-pressed', String(active));
  }, { signal });
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.key.toLowerCase() === 'r') navigation.reset();
    if (event.key.toLowerCase() === 'f' && document.fullscreenEnabled) void toggleFullscreen();
  }, { signal });

  function frame(timestamp) {
    if (deviceRatio !== (window.devicePixelRatio || 1)) resize();
    const interval = previous ? timestamp - previous : 16.7;
    previous = timestamp;
    average += (Math.min(interval, 85) - average) * .05;
    if (timestamp - lastAdjustment > 1650) {
      const next = average > 23 ? Math.max(.67, quality - .10)
        : average < 18 ? Math.min(1, quality + .05) : quality;
      if (next !== quality) { quality = next; resolution(); }
      lastAdjustment = timestamp;
    }
    const delta = Math.min(interval / 1000, .05);
    elapsed += delta;
    const artTime = motion.matches ? 0 : elapsed;
    navigation.update(delta);
    relic.update(artTime);
    sea.update(artTime, elapsed);
    dust.update(artTime, elapsed);
    atmosphere.update(artTime);
    renderer.render(scene, camera);
  }

  function syncLoop() {
    previous = 0;
    average = 16.7;
    renderer.setAnimationLoop(document.hidden || lost || disposed ? null : frame);
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    setStatus('正在恢复渲染');
    syncLoop();
  }, { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    setStatus('镜海实时渲染');
    resize();
    syncLoop();
  }, { signal });
  document.addEventListener('visibilitychange', syncLoop, { signal });

  function dispose() {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    observer.disconnect();
    controls.abort();
    const geometries = new Set();
    const materials = new Set();
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material && object !== sea.surface) materials.add(object.material);
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    sea.dispose();
    scene.clear();
    renderer.dispose();
    if (!context.isContextLost()) renderer.forceContextLoss();
    canvas.remove();
  }

  window.addEventListener('pagehide', event => { if (!event.persisted) dispose(); }, { signal });
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  resize();
  syncLoop();
}

start();
