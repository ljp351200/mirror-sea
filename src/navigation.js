import * as THREE from 'three';

const defaults = { azimuth: 0, elevation: -.053, zoom: 1 };

export function createNavigation(stage, camera, onSplash, signal) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const aim = { ...defaults };
  const actual = { ...defaults };
  const focus = new THREE.Vector3(0, 3.77, 0);
  const ray = new THREE.Raycaster();
  const screen = new THREE.Vector2();
  const point = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointers = new Map();
  let portrait = false;
  let shifted = false;
  let pinch = 0;
  let swipe = 0;

  function pairDistance() {
    const [first, second] = pointers.values();
    return Math.hypot(first.x - second.x, first.y - second.y);
  }

  function zoom(amount) {
    aim.zoom = THREE.MathUtils.clamp(aim.zoom * amount, .63, 1.62);
  }

  function orbit(x, y) {
    aim.azimuth -= x * .0048;
    aim.elevation = THREE.MathUtils.clamp(aim.elevation + y*.0035, -.155, .47);
  }

  function splash(x, y) {
    const bounds = stage.getBoundingClientRect();
    screen.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2);
    ray.setFromCamera(screen, camera);
    if (ray.ray.intersectPlane(plane, point) && point.distanceToSquared(camera.position) < 1400) {
      onSplash(point, 1);
    } else {
      // A click on the floating relic disturbs the surface beneath it.
      point.set(screen.x * 3, 0, 0);
      onSplash(point, 1.25);
    }
  }

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    if (pointers.size === 0) { shifted = false; swipe = 0; }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
    if (pointers.size === 2) { pinch = pairDistance(); shifted = true; }
  }, { signal });

  stage.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (pointers.size === 1) {
      swipe += Math.hypot(dx, dy);
      if (swipe > 4) { shifted = true; orbit(dx, dy); }
    } else if (pointers.size === 2) {
      const next = pairDistance();
      if (next > 1 && pinch > 1) zoom(pinch / next);
      pinch = next;
    }
  }, { signal });

  stage.addEventListener('pointerup', event => {
    if (!pointers.delete(event.pointerId)) return;
    if (!shifted && pointers.size === 0) splash(event.clientX, event.clientY);
    if (pointers.size === 2) pinch = pairDistance();
  }, { signal });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    stage.addEventListener(type, event => {
      pointers.delete(event.pointerId);
      if (pointers.size === 2) pinch = pairDistance();
    }, { signal });
  }
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    zoom(Math.exp(THREE.MathUtils.clamp(event.deltaY * unit * .00115, -.36, .36)));
  }, { passive: false, signal });

  stage.addEventListener('keydown', event => {
    const arrows = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
    const direction = arrows[event.key];
    if (direction) orbit(...direction);
    else if (event.key === '+' || event.key === '=') zoom(.90);
    else if (event.key === '-') zoom(1.11);
    else if (event.key === 'Enter' || event.key === ' ') {
      const bounds = stage.getBoundingClientRect();
      splash(bounds.left + bounds.width * .62, bounds.top + bounds.height * .71);
    } else return;
    event.preventDefault();
  }, { signal });

  return {
    reset() {
      const revolution = 2 * Math.PI;
      aim.azimuth = Math.round(actual.azimuth / revolution) * revolution;
      aim.elevation = defaults.elevation;
      aim.zoom = defaults.zoom;
    },
    resize(width, height) {
      portrait = width / height < 1.04;
      camera.clearViewOffset();
      camera.aspect = width / height;
      camera.fov = portrait ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(.42, .271 / camera.aspect))) : 41;
      camera.updateProjectionMatrix();
      camera.setViewOffset(width, height, portrait ? 0 : -width*.165, portrait ? -height*.102 : 0, width, height);
    },
    update(delta) {
      const response = reducedMotion.matches ? 1 : 1 - Math.exp(-delta * 9.5);
      actual.azimuth = THREE.MathUtils.lerp(actual.azimuth, aim.azimuth, response);
      actual.elevation = THREE.MathUtils.lerp(actual.elevation, aim.elevation, response);
      actual.zoom = THREE.MathUtils.lerp(actual.zoom, aim.zoom, response);
      const distance = (portrait ? 31 : 23) * actual.zoom;
      const horizontal = distance * Math.cos(actual.elevation);
      camera.position.set(
        Math.sin(actual.azimuth) * horizontal,
        Math.max(1.42, focus.y + Math.sin(actual.elevation) * distance),
        Math.cos(actual.azimuth) * horizontal,
      );
      camera.lookAt(focus);
      camera.updateMatrixWorld();
    },
  };
}
