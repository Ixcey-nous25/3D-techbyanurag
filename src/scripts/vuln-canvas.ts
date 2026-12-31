import {
  AmbientLight,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

type Severity = 'critical' | 'high' | 'medium' | 'low';

interface VulnerabilityNode {
  id: string;
  label: string;
  severity: Severity;
  description: string;
}

interface GraphPreset {
  id: string;
  label: string;
  nodes: VulnerabilityNode[];
}

const MAX_NODES = 32;
const MAX_PRESETS = 3;
const MAX_LABEL_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 240;
const MAX_FPS = 30;
const severityColors: Record<Severity, number> = {
  critical: 0xf87171,
  high: 0xfbbf24,
  medium: 0x22d3ee,
  low: 0x34d399,
};

function isSeverity(value: unknown): value is Severity {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(severityColors, value)
  );
}

function validateNodes(value: unknown): VulnerabilityNode[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_NODES) {
    throw new Error(`Graph data must contain between 1 and ${MAX_NODES} nodes.`);
  }

  const ids = new Set<string>();
  return value.map((entry: unknown, index: number) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`Graph node ${index + 1} must be an object.`);
    }

    const record = entry as Record<string, unknown>;
    const allowedKeys = ['id', 'label', 'severity', 'description'];
    if (
      Object.keys(record).some((key) => !allowedKeys.includes(key)) ||
      !allowedKeys.every((key) => Object.prototype.hasOwnProperty.call(record, key))
    ) {
      throw new Error(`Graph node ${index + 1} has an invalid shape.`);
    }

    const { id, label, severity, description } = record;
    if (
      typeof id !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(id) ||
      ids.has(id)
    ) {
      throw new Error(`Graph node ${index + 1} has an invalid or duplicate ID.`);
    }
    if (
      typeof label !== 'string' ||
      label.trim().length === 0 ||
      label.length > MAX_LABEL_LENGTH ||
      /[\u0000-\u001f\u007f]/.test(label)
    ) {
      throw new Error(`Graph node ${index + 1} has an invalid label.`);
    }
    if (!isSeverity(severity)) {
      throw new Error(`Graph node ${index + 1} has an invalid severity.`);
    }
    if (
      typeof description !== 'string' ||
      description.trim().length === 0 ||
      description.length > MAX_DESCRIPTION_LENGTH ||
      /[\u0000-\u001f\u007f]/.test(description)
    ) {
      throw new Error(`Graph node ${index + 1} has an invalid description.`);
    }

    ids.add(id);
    return { id, label: label.trim(), severity, description: description.trim() };
  });
}

function parsePresets(raw: string): GraphPreset[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > MAX_PRESETS) {
    throw new Error(`Graph data must contain between 2 and ${MAX_PRESETS} presets.`);
  }

  const ids = new Set<string>();
  return parsed.map((entry: unknown, index: number) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`Graph preset ${index + 1} must be an object.`);
    }

    const record = entry as Record<string, unknown>;
    const allowedKeys = ['id', 'label', 'nodes'];
    if (
      Object.keys(record).some((key) => !allowedKeys.includes(key)) ||
      !allowedKeys.every((key) => Object.prototype.hasOwnProperty.call(record, key))
    ) {
      throw new Error(`Graph preset ${index + 1} has an invalid shape.`);
    }

    const { id, label, nodes } = record;
    if (
      typeof id !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(id) ||
      ids.has(id)
    ) {
      throw new Error(`Graph preset ${index + 1} has an invalid or duplicate ID.`);
    }
    if (
      typeof label !== 'string' ||
      label.trim().length === 0 ||
      label.length > 50 ||
      /[\u0000-\u001f\u007f]/.test(label)
    ) {
      throw new Error(`Graph preset ${index + 1} has an invalid label.`);
    }

    ids.add(id);
    return { id, label: label.trim(), nodes: validateNodes(nodes) };
  });
}

export function mountVulnCanvas(
  wrap: HTMLElement,
  canvas: HTMLCanvasElement,
  tooltip: HTMLElement,
  selector: HTMLSelectElement,
) {
  let presets: GraphPreset[];
  let activePreset: GraphPreset;
  try {
    presets = parsePresets(canvas.dataset.presets ?? '');
    const selectedPreset = presets.find((preset) => preset.id === selector.value);
    if (!selectedPreset) throw new Error('The selected graph preset is not available.');
    activePreset = selectedPreset;
  } catch (error) {
    console.error('Unable to render the vulnerability graph: invalid preset data.', error);
    tooltip.textContent = 'Visualization unavailable: invalid graph data.';
    tooltip.classList.remove('hidden');
    return;
  }

  let nodes = activePreset.nodes;
  const scene = new Scene();
  const camera = new PerspectiveCamera(55, 1, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5;
  controls.maxDistance = 16;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.7;

  const group = new Group();
  scene.add(group);

  const geometry = new IcosahedronGeometry(0.42, 2);
  const material = new MeshStandardMaterial({
    roughness: 0.35,
    emissive: 0xffffff,
    emissiveIntensity: 0.55,
  });
  const nodeMesh = new InstancedMesh(geometry, material, MAX_NODES);
  nodeMesh.count = nodes.length;
  nodeMesh.frustumCulled = true;

  let positions: Vector3[] = [];
  let baseColors: Color[] = [];
  const transform = new Matrix4();
  const point = new Vector3();
  group.add(nodeMesh);

  const connectionMaterial = new LineBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.22,
  });
  let connectionGeometry = new BufferGeometry();
  let connections = new LineSegments(connectionGeometry, connectionMaterial);
  group.add(connections);

  scene.add(new AmbientLight(0xffffff, 0.5));
  const keyLight = new DirectionalLight(0x34d399, 1.6);
  keyLight.position.set(4, 6, 8);
  scene.add(keyLight);

  const raycaster = new Raycaster();
  const pointer = new Vector2(-10, -10);
  let pointerX = 0;
  let pointerY = 0;
  let pointerInside = false;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerDown = false;
  let hoveredIndex: number | null = null;
  let selectedIndex: number | null = null;
  let activeIndex: number | null = null;
  let visible = false;
  let disposed = false;
  let animationFrame: number | undefined;
  let lastFrameTime = 0;
  let elapsed = 0;

  function applyPreset(preset: GraphPreset) {
    activePreset = preset;
    nodes = preset.nodes;
    positions = [];
    baseColors = [];
    nodeMesh.count = nodes.length;

    nodes.forEach((node, index) => {
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      const y = 1 - (index / Math.max(nodes.length - 1, 1)) * 2;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * index;
      point.set(Math.cos(theta) * radius * 3.2, y * 2.4, Math.sin(theta) * radius * 3.2);
      positions.push(point.clone());

      const color = new Color(severityColors[node.severity]);
      baseColors.push(color);
      nodeMesh.setColorAt(index, color);
      transform.makeTranslation(point.x, point.y, point.z);
      nodeMesh.setMatrixAt(index, transform);
    });

    nodeMesh.instanceMatrix.needsUpdate = true;
    if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;
    nodeMesh.computeBoundingSphere();
    if (nodeMesh.boundingSphere) nodeMesh.boundingSphere.radius += 0.18;

    const connectionPoints: Vector3[] = [];
    for (let index = 0; index < positions.length; index += 1) {
      const next = (index + 2) % positions.length;
      if (index !== next) connectionPoints.push(positions[index], positions[next]);
    }
    group.remove(connections);
    connectionGeometry.dispose();
    connectionGeometry = new BufferGeometry().setFromPoints(connectionPoints);
    connections = new LineSegments(connectionGeometry, connectionMaterial);
    group.add(connections);

    selectedIndex = null;
    hoveredIndex = null;
    activeIndex = null;
    pointerInside = false;
    selector.value = preset.id;
    tooltip.classList.add('hidden');
  }

  const resizeObserver = new ResizeObserver(resize);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateAnimation();
  });

  function resize() {
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (width <= 0 || height <= 0) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.25 : 1.75));
    renderer.setSize(width, height, false);
  }

  function setPointer(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    pointerX = event.clientX - rect.left;
    pointerY = event.clientY - rect.top;
  }

  function updateActiveNode() {
    const nextActive = hoveredIndex ?? selectedIndex;
    if (nextActive === activeIndex) return;

    if (activeIndex !== null) nodeMesh.setColorAt(activeIndex, baseColors[activeIndex]);
    activeIndex = nextActive;
    if (activeIndex !== null) {
      nodeMesh.setColorAt(activeIndex, baseColors[activeIndex].clone().multiplyScalar(1.3));
    }
    if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;
  }

  function updateTooltip() {
    const index = hoveredIndex ?? selectedIndex;
    updateActiveNode();
    if (index === null) {
      tooltip.classList.add('hidden');
      return;
    }

    const node = nodes[index];
    tooltip.textContent = `${node.label} · ${node.severity}: ${node.description}`;
    tooltip.classList.remove('hidden');
    const rect = wrap.getBoundingClientRect();
    const x = hoveredIndex !== null ? pointerX : rect.width / 2;
    const y = hoveredIndex !== null ? pointerY : rect.height / 2;
    tooltip.style.left = `${Math.max(12, Math.min(rect.width - 12, x))}px`;
    tooltip.style.top = `${Math.max(56, Math.min(rect.height - 16, y - 12))}px`;
  }

  function onPointerMove(event: PointerEvent) {
    setPointer(event);
    pointerInside = true;
    if (!pointerDown) canvas.classList.remove('cursor-grabbing');
  }

  function onPresetChange() {
    const preset = presets.find((candidate) => candidate.id === selector.value);
    if (!preset) {
      console.error('Unable to select an unknown vulnerability graph preset.');
      selector.value = activePreset.id;
      return;
    }
    applyPreset(preset);
  }

  function onPointerDown(event: PointerEvent) {
    pointerDown = true;
    pointerStartX = event.clientX;
    pointerStartY = event.clientY;
    canvas.classList.add('cursor-grabbing');
  }

  function onPointerUp(event: PointerEvent) {
    const wasClick =
      pointerDown &&
      Math.hypot(event.clientX - pointerStartX, event.clientY - pointerStartY) < 6;
    pointerDown = false;
    canvas.classList.remove('cursor-grabbing');
    if (!wasClick) return;

    setPointer(event);
    pointerInside = true;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObject(nodeMesh)[0];
    const hitIndex = hit?.instanceId ?? null;
    selectedIndex = hitIndex !== null && selectedIndex !== hitIndex ? hitIndex : null;
    updateTooltip();
  }

  function onPointerLeave() {
    pointerInside = false;
    pointerDown = false;
    hoveredIndex = null;
    if (selectedIndex === null) updateTooltip();
    canvas.classList.remove('cursor-pointer');
    canvas.classList.add('cursor-grab');
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      selectedIndex = null;
      updateTooltip();
      return;
    }

    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    if (event.key === 'Enter' && activeIndex !== null) {
      selectedIndex = selectedIndex === activeIndex ? null : activeIndex;
    } else {
      const currentIndex = activeIndex ?? (direction > 0 ? -1 : 0);
      selectedIndex = (currentIndex + direction + nodes.length) % nodes.length;
    }
    hoveredIndex = null;
    pointerInside = false;
    updateTooltip();
  }

  function updateAnimation() {
    const shouldRender = visible && document.visibilityState === 'visible' && !disposed;
    if (shouldRender && animationFrame === undefined) {
      animationFrame = requestAnimationFrame(animate);
    } else if (!shouldRender && animationFrame !== undefined) {
      cancelAnimationFrame(animationFrame);
      animationFrame = undefined;
    }
  }

  function animate(now: number) {
    animationFrame = undefined;
    if (!visible || document.visibilityState !== 'visible' || disposed) return;

    const frameInterval = 1000 / MAX_FPS;
    if (now - lastFrameTime >= frameInterval) {
      const delta = lastFrameTime === 0 ? frameInterval / 1000 : Math.min((now - lastFrameTime) / 1000, 0.1);
      lastFrameTime = now;
      elapsed += delta;
      controls.update();

      nodes.forEach((_, index) => {
        const base = positions[index];
        const bob = Math.sin(elapsed * 0.8 + index * 0.7) * 0.12;
        const scale = index === activeIndex ? 1.18 : 1;
        point.set(base.x, base.y + bob, base.z);
        transform.makeScale(scale, scale, scale);
        transform.setPosition(point);
        nodeMesh.setMatrixAt(index, transform);
      });
      nodeMesh.instanceMatrix.needsUpdate = true;

      hoveredIndex = null;
      if (pointerInside) {
        raycaster.setFromCamera(pointer, camera);
        hoveredIndex = raycaster.intersectObject(nodeMesh)[0]?.instanceId ?? null;
        canvas.classList.toggle('cursor-pointer', hoveredIndex !== null);
        canvas.classList.toggle('cursor-grab', hoveredIndex === null);
        updateTooltip();
      } else if (selectedIndex !== null) {
        updateTooltip();
      }

      renderer.render(scene, camera);
    }
    animationFrame = requestAnimationFrame(animate);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    controls.dispose();
    geometry.dispose();
    material.dispose();
    connectionGeometry.dispose();
    connectionMaterial.dispose();
    renderer.dispose();
    document.removeEventListener('visibilitychange', updateAnimation);
    window.removeEventListener('pagehide', onPageHide);
    selector.removeEventListener('change', onPresetChange);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerLeave);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('keydown', onKeyDown);
  }

  function onPageHide(event: PageTransitionEvent) {
    if (!event.persisted) dispose();
  }

  resizeObserver.observe(wrap);
  visibilityObserver.observe(wrap);
  applyPreset(activePreset);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerLeave);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('keydown', onKeyDown);
  selector.addEventListener('change', onPresetChange);
  document.addEventListener('visibilitychange', updateAnimation);
  window.addEventListener('pagehide', onPageHide);
  resize();
}
