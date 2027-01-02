import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Line,
  LineBasicMaterial,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  vulnerabilityScenarios,
  type DeviceId,
  type ScenarioStep,
  type VulnerabilityScenario,
} from '../data/vulnerability-scenarios';

const MAX_FPS = 30;
const MAX_PIXEL_RATIO = 1.5;

const deviceLabels: Record<DeviceId, string> = {
  attacker: 'Attacker laptop / terminal',
  victim: 'Victim browser / PC',
  server: 'Web server / API',
  database: 'Database',
};

const devicePositions: Record<DeviceId, number> = {
  attacker: -2.7,
  victim: -0.9,
  server: 0.9,
  database: 2.7,
};

function isDeviceId(value: unknown): value is DeviceId {
  return value === 'attacker' || value === 'victim' || value === 'server' || value === 'database';
}

export function mountVulnerabilitySimulation(
  root: HTMLElement,
  wrap: HTMLElement,
  canvas: HTMLCanvasElement,
): void {
  function requireElement<T extends Element>(id: string): T {
    const element = root.querySelector<T>(`#${id}`);
    if (!element) throw new Error(`The vulnerability breakdown control #${id} is missing.`);
    return element;
  }

  const selector = requireElement<HTMLSelectElement>('scenario-select');
  const modeToggle = requireElement<HTMLButtonElement>('mode-toggle');
  const previousButton = requireElement<HTMLButtonElement>('prev-step');
  const playButton = requireElement<HTMLButtonElement>('play-pause');
  const nextButton = requireElement<HTMLButtonElement>('next-step');
  const flowStatus = requireElement<HTMLElement>('flow-status');
  const stageLabel = requireElement<HTMLElement>('step-stage');
  const stepTitle = requireElement<HTMLElement>('step-title');
  const explanation = requireElement<HTMLElement>('step-explanation');
  const codeMode = requireElement<HTMLElement>('code-mode');
  const code = requireElement<HTMLElement>('step-code');
  const takeaway = requireElement<HTMLElement>('step-takeaway');
  const stepCount = requireElement<HTMLElement>('step-count');
  const deviceTitle = requireElement<HTMLElement>('device-title');
  const deviceRole = requireElement<HTMLElement>('device-role');
  const deviceList = requireElement<HTMLElement>('device-list');
  const fallbackElement = root.querySelector<HTMLElement>('[data-webgl-fallback]');
  const fallbackMessageElement = root.querySelector<HTMLElement>('[data-webgl-fallback-message]');
  if (!fallbackElement || !fallbackMessageElement) throw new Error('The WebGL fallback markup is missing.');
  const fallback: HTMLElement = fallbackElement;
  const fallbackMessage: HTMLElement = fallbackMessageElement;
  const deviceButtons = [...deviceList.querySelectorAll<HTMLButtonElement>('[data-device-id]')]
    .filter((button) => isDeviceId(button.dataset.deviceId));
  if (deviceButtons.length !== Object.keys(deviceLabels).length) {
    throw new Error('The accessible device controls are incomplete.');
  }

  const initialScenario = vulnerabilityScenarios.find((scenario) => scenario.id === selector.value);
  if (!initialScenario) throw new Error('The selected vulnerability scenario is unavailable.');
  let selectedDevice: DeviceId | null = null;
  let activeScenario: VulnerabilityScenario = initialScenario;
  let stepIndex = 0;
  let patched = false;
  let playbackTimer: number | undefined;
  let animationFrame: number | undefined;
  let rendererReady = false;

  function updateDevicePanel(): void {
    for (const button of deviceButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.deviceId === selectedDevice));
    }
    if (!selectedDevice) {
      deviceTitle.textContent = 'Select a device';
      deviceRole.textContent = 'Choose a device to see its role in the current scenario.';
      return;
    }
    deviceTitle.textContent = deviceLabels[selectedDevice];
    deviceRole.textContent = activeScenario.roles[selectedDevice];
  }

  function setSelectedDevice(deviceId: DeviceId | null): void {
    selectedDevice = deviceId;
    updateDevicePanel();
    if (rendererReady) updateDeviceHighlight(currentStep());
  }

  function activateFallback(message: string): void {
    rendererReady = false;
    wrap.dataset.webglFallback = 'true';
    fallback.hidden = false;
    fallbackMessage.textContent = message;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.tabIndex = -1;
    flowStatus.textContent = '3D rendering is unavailable. Use the accessible device controls to inspect the simulation.';
    stopPlayback();
    if (animationFrame !== undefined) {
      cancelAnimationFrame(animationFrame);
      animationFrame = undefined;
    }
    if (document.activeElement === canvas) deviceButtons[0]?.focus({ preventScroll: true });
  }

  const onDeviceButtonClick = (event: Event): void => {
    const button = event.currentTarget;
    if (!(button instanceof HTMLButtonElement) || !isDeviceId(button.dataset.deviceId)) return;
    setSelectedDevice(button.dataset.deviceId);
  };
  const onDeviceListKeydown = (event: KeyboardEvent): void => {
    const currentButton = event.target;
    if (!(currentButton instanceof HTMLButtonElement) || !deviceButtons.includes(currentButton)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setSelectedDevice(null);
      return;
    }
    const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1
      : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1
        : 0;
    if (!direction) return;
    event.preventDefault();
    const currentIndex = deviceButtons.indexOf(currentButton);
    const nextIndex = (currentIndex + direction + deviceButtons.length) % deviceButtons.length;
    deviceButtons[nextIndex].focus();
    deviceButtons[nextIndex].click();
  };
  deviceButtons.forEach((button) => button.addEventListener('click', onDeviceButtonClick));
  deviceList.addEventListener('keydown', onDeviceListKeydown);
  updateDevicePanel();

  const scene = new Scene();
  scene.background = new Color(0x090e12);
  const camera = new PerspectiveCamera(38, 1, 0.1, 60);
  camera.position.set(0, 6.2, 12.5);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'low-power',
    });
  } catch {
    activateFallback('WebGL is disabled or unavailable in this browser.');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.8, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.minDistance = 8;
  controls.maxDistance = 22;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.75;
  controls.panSpeed = 0.7;

  scene.add(new AmbientLight(0xffffff, 1.7));
  const keyLight = new DirectionalLight(0xd9f4ff, 2.1);
  keyLight.position.set(-4, 8, 7);
  scene.add(keyLight);
  const fillLight = new DirectionalLight(0x10b981, 1.15);
  fillLight.position.set(5, 3, -5);
  scene.add(fillLight);

  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const dynamicGeometries = new Set<BufferGeometry>();
  const dynamicMaterials = new Set<Material>();
  const deviceGroups = new Map<DeviceId, Group>();
  const deviceMaterials = new Map<DeviceId, Set<MeshStandardMaterial>>();
  const baseEmissives = new Map<MeshStandardMaterial, { color: number; intensity: number }>();
  const flowGroup = new Group();
  scene.add(flowGroup);

  function addMesh(
    parent: Object3D,
    geometry: BufferGeometry,
    material: Material,
    position: [number, number, number],
    deviceId?: DeviceId,
  ): Mesh {
    geometries.add(geometry);
    materials.add(material);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);

    if (deviceId && material instanceof MeshStandardMaterial) {
      const set = deviceMaterials.get(deviceId) ?? new Set<MeshStandardMaterial>();
      set.add(material);
      deviceMaterials.set(deviceId, set);
      baseEmissives.set(material, {
        color: material.emissive.getHex(),
        intensity: material.emissiveIntensity,
      });
    }

    return mesh;
  }

  function addBox(
    parent: Object3D,
    size: [number, number, number],
    color: number,
    position: [number, number, number],
    deviceId?: DeviceId,
    emissive = 0x000000,
  ): Mesh {
    return addMesh(
      parent,
      new BoxGeometry(...size),
      new MeshStandardMaterial({
        color,
        metalness: 0.38,
        roughness: 0.43,
        emissive,
        emissiveIntensity: emissive ? 0.35 : 0,
      }),
      position,
      deviceId,
    );
  }

  function addScreen(
    parent: Object3D,
    width: number,
    height: number,
    position: [number, number, number],
    color: number,
    deviceId: DeviceId,
  ): void {
    addMesh(
      parent,
      new BoxGeometry(width, height, 0.025),
      new MeshBasicMaterial({ color }),
      position,
      deviceId,
    );
  }

  function addDevice(id: DeviceId): Group {
    const group = new Group();
    group.position.x = devicePositions[id];
    group.userData.deviceId = id;
    deviceGroups.set(id, group);
    scene.add(group);
    return group;
  }

  function createVictimPc(): void {
    const id: DeviceId = 'victim';
    const group = addDevice(id);
    const monitor = new Group();
    monitor.position.set(0, 1.15, 0);
    group.add(monitor);

    addBox(monitor, [1.58, 1.03, 0.13], 0x263645, [0, 0, 0], id);
    addScreen(monitor, 1.39, 0.83, [0, 0.015, 0.08], 0x071a22, id);
    addBox(monitor, [0.83, 0.045, 0.012], 0x34d399, [-0.16, 0.28, 0.101], id, 0x10b981);
    addBox(monitor, [1.04, 0.035, 0.012], 0x60a5fa, [-0.04, 0.15, 0.101], id, 0x2563eb);
    addBox(monitor, [0.72, 0.035, 0.012], 0x22c55e, [-0.19, 0.03, 0.101], id, 0x16a34a);
    addBox(monitor, [0.92, 0.035, 0.012], 0x38bdf8, [-0.09, -0.09, 0.101], id, 0x0284c7);
    addBox(group, [0.18, 0.42, 0.18], 0x536273, [0, 0.58, 0], id);
    addBox(group, [0.95, 0.08, 0.42], 0x536273, [0, 0.31, 0.02], id);
    addBox(group, [1.18, 0.09, 0.58], 0x273747, [0, 0.09, 0.57], id);
    for (let row = 0; row < 3; row += 1) {
      addBox(group, [0.87, 0.018, 0.018], 0x94a3b8, [0, 0.146, 0.39 + row * 0.12], id);
    }
  }

  function createAttackerLaptop(): void {
    const id: DeviceId = 'attacker';
    const group = addDevice(id);
    addBox(group, [1.42, 0.12, 0.88], 0x35485a, [0, 0.15, 0.14], id);

    const display = new Group();
    display.position.set(0, 0.57, -0.32);
    display.rotation.x = -0.2;
    group.add(display);
    addBox(display, [1.36, 0.88, 0.09], 0x334155, [0, 0, 0], id);
    addScreen(display, 1.18, 0.7, [0, 0, 0.057], 0x03140d, id);
    addBox(display, [0.86, 0.045, 0.012], 0x34d399, [-0.1, 0.23, 0.073], id, 0x10b981);
    addBox(display, [0.68, 0.035, 0.012], 0x22c55e, [-0.19, 0.1, 0.073], id, 0x16a34a);
    addBox(display, [0.95, 0.035, 0.012], 0x4ade80, [-0.05, -0.03, 0.073], id, 0x22c55e);
    addBox(display, [0.59, 0.035, 0.012], 0x86efac, [-0.22, -0.16, 0.073], id, 0x4ade80);

    for (let row = 0; row < 3; row += 1) {
      addBox(group, [1.02, 0.018, 0.02], 0x94a3b8, [0, 0.218, 0.01 + row * 0.13], id);
    }
    addBox(group, [0.32, 0.016, 0.08], 0x64748b, [0, 0.219, 0.48], id);
  }

  function createServerRack(): void {
    const id: DeviceId = 'server';
    const group = addDevice(id);
    addBox(group, [1.2, 1.72, 0.72], 0x263445, [0, 0.87, 0], id);
    addBox(group, [1.04, 1.55, 0.055], 0x101923, [0, 0.87, 0.39], id);

    for (let rack = 0; rack < 3; rack += 1) {
      const y = 0.34 + rack * 0.49;
      addBox(group, [0.91, 0.37, 0.065], 0x394b5e, [0, y, 0.435], id);
      addBox(group, [0.54, 0.035, 0.016], 0x17212b, [-0.1, y + 0.07, 0.477], id);
      addBox(group, [0.68, 0.025, 0.016], 0x64748b, [-0.02, y - 0.04, 0.477], id);
      addMesh(
        group,
        new SphereGeometry(0.045, 12, 8),
        new MeshStandardMaterial({
          color: rack === 1 ? 0xfbbf24 : 0x34d399,
          emissive: rack === 1 ? 0xf59e0b : 0x10b981,
          emissiveIntensity: 0.7,
        }),
        [0.32, y + 0.07, 0.49],
        id,
      );
      addMesh(
        group,
        new SphereGeometry(0.035, 12, 8),
        new MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.55 }),
        [0.2, y + 0.07, 0.49],
        id,
      );
    }
  }

  function createDatabase(): void {
    const id: DeviceId = 'database';
    const group = addDevice(id);
    addBox(group, [1.36, 0.12, 0.9], 0x1b2b36, [0, 0.08, 0], id);

    for (let layer = 0; layer < 3; layer += 1) {
      const y = 0.36 + layer * 0.39;
      addMesh(
        group,
        new CylinderGeometry(0.57, 0.57, 0.34, 32),
        new MeshStandardMaterial({
          color: layer === 1 ? 0x1d5962 : 0x21616a,
          metalness: 0.32,
          roughness: 0.36,
          emissive: 0x064e55,
          emissiveIntensity: 0.18,
        }),
        [0, y, 0],
        id,
      );
      addMesh(
        group,
        new TorusGeometry(0.53, 0.025, 8, 32),
        new MeshStandardMaterial({ color: 0x5eead4, emissive: 0x14b8a6, emissiveIntensity: 0.35 }),
        [0, y + 0.17, 0],
        id,
      ).rotation.x = Math.PI / 2;
    }
  }

  createAttackerLaptop();
  createVictimPc();
  createServerRack();
  createDatabase();

  const groundGeometry = new PlaneGeometry(9, 3.2);
  const groundMaterial = new MeshStandardMaterial({
    color: 0x111a22,
    metalness: 0.16,
    roughness: 0.78,
  });
  const ground = addMesh(scene, groundGeometry, groundMaterial, [0, -0.055, 0]);
  ground.rotation.x = -Math.PI / 2;

  const anchors: Record<DeviceId, Vector3> = {
    attacker: new Vector3(devicePositions.attacker, 1.05, 0.52),
    victim: new Vector3(devicePositions.victim, 1.55, 0.42),
    server: new Vector3(devicePositions.server, 1.42, 0.5),
    database: new Vector3(devicePositions.database, 1.38, 0.48),
  };

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let pointerDown: { x: number; y: number } | null = null;
  let flowPacket: Mesh | undefined;
  let flowPoints: Vector3[] = [];
  let flowLength = 0;
  let elapsed = 0;
  let lastFrameTime = 0;
  let inViewport = false;
  let disposed = false;

  function clearFlow(): void {
    flowGroup.clear();
    for (const geometry of dynamicGeometries) geometry.dispose();
    for (const material of dynamicMaterials) material.dispose();
    dynamicGeometries.clear();
    dynamicMaterials.clear();
    flowPacket = undefined;
    flowPoints = [];
    flowLength = 0;
  }

  function updateFlow(step: ScenarioStep): void {
    clearFlow();
    let route = [...step.path];
    if (patched && step.blockAt) {
      const blockIndex = route.indexOf(step.blockAt);
      if (blockIndex >= 0) route = route.slice(0, blockIndex + 1);
    }

    flowPoints = route.map((deviceId) => anchors[deviceId].clone());
    for (let index = 1; index < flowPoints.length; index += 1) {
      flowLength += flowPoints[index - 1].distanceTo(flowPoints[index]);
    }

    const color = patched ? 0x34d399 : 0xf87171;
    if (flowPoints.length > 1) {
      const geometry = new BufferGeometry().setFromPoints(flowPoints);
      const material = new LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
      });
      dynamicGeometries.add(geometry);
      dynamicMaterials.add(material);
      flowGroup.add(new Line(geometry, material));

      const packetGeometry = new SphereGeometry(0.12, 16, 12);
      const packetMaterial = new MeshBasicMaterial({ color });
      dynamicGeometries.add(packetGeometry);
      dynamicMaterials.add(packetMaterial);
      flowPacket = new Mesh(packetGeometry, packetMaterial);
      flowGroup.add(flowPacket);
    }

    if (patched && step.blockAt && anchors[step.blockAt]) {
      const shieldGeometry = new OctahedronGeometry(0.3, 0);
      const shieldMaterial = new MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 0.8,
        wireframe: true,
      });
      dynamicGeometries.add(shieldGeometry);
      dynamicMaterials.add(shieldMaterial);
      const shield = new Mesh(shieldGeometry, shieldMaterial);
      shield.position.copy(anchors[step.blockAt]).add(new Vector3(0, 0.48, 0.25));
      flowGroup.add(shield);
      flowStatus.textContent = `Patched flow blocked at ${deviceLabels[step.blockAt]}. Simulation only; no request is sent.`;
    } else if (patched) {
      flowStatus.textContent = 'Safe input reaches the modeled entry point; no exploit packet is sent.';
    } else {
      flowStatus.textContent = 'Vulnerable path shown in red. All traffic and effects are simulated locally.';
    }
  }

  function updateDeviceHighlight(step: ScenarioStep): void {
    const pathDevices = new Set(step.path);
    for (const [deviceId, group] of deviceGroups) {
      const selected = selectedDevice === deviceId;
      const onPath = pathDevices.has(deviceId);
      group.scale.setScalar(selected ? 1.1 : onPath ? 1.035 : 1);

      for (const material of deviceMaterials.get(deviceId) ?? []) {
        const base = baseEmissives.get(material);
        if (!base) continue;
        if (selected) {
          material.emissive.setHex(0x34d399);
          material.emissiveIntensity = 0.7;
        } else if (onPath) {
          material.emissive.setHex(patched ? 0x10b981 : 0xef4444);
          material.emissiveIntensity = 0.34;
        } else {
          material.emissive.setHex(base.color);
          material.emissiveIntensity = base.intensity;
        }
      }
    }
  }

  function currentStep(): ScenarioStep {
    return activeScenario.steps[stepIndex];
  }

  function updatePanel(): void {
    const step = currentStep();
    stageLabel.textContent = `Stage ${stepIndex + 1} of 4 · ${step.stage}`;
    stepTitle.textContent = step.title;
    explanation.textContent = step.explanation;
    codeMode.textContent = patched ? 'Patched control' : 'Vulnerable example · inert';
    code.textContent = patched ? step.patchedSnippet : step.vulnerableSnippet;
    takeaway.textContent = step.takeaway;
    stepCount.textContent = `${activeScenario.label} · ${stepIndex + 1} / ${activeScenario.steps.length}`;
    modeToggle.setAttribute('aria-pressed', String(patched));
    modeToggle.textContent = patched ? 'Mode: Patched' : 'Mode: Vulnerable';
    modeToggle.className = patched
      ? 'rounded-md border border-emerald-400/50 bg-emerald-400/10 px-3 py-2 font-mono text-xs text-emerald-300 transition hover:bg-emerald-400/20'
      : 'rounded-md border border-red-400/50 bg-red-400/10 px-3 py-2 font-mono text-xs text-red-300 transition hover:bg-red-400/20';
    updateDevicePanel();
    updateDeviceHighlight(step);
    updateFlow(step);
  }

  function stopPlayback(): void {
    if (playbackTimer !== undefined) {
      window.clearInterval(playbackTimer);
      playbackTimer = undefined;
    }
    playButton.textContent = 'Play';
    playButton.setAttribute('aria-pressed', 'false');
  }

  function setStep(nextIndex: number): void {
    stepIndex = (nextIndex + activeScenario.steps.length) % activeScenario.steps.length;
    updatePanel();
  }

  function setScenario(scenarioId: string): void {
    const nextScenario = vulnerabilityScenarios.find((scenario) => scenario.id === scenarioId);
    if (!nextScenario) {
      console.error('Unknown vulnerability scenario selected.');
      selector.value = activeScenario.id;
      return;
    }
    stopPlayback();
    activeScenario = nextScenario;
    stepIndex = 0;
    setSelectedDevice(null);
    updatePanel();
  }

  function setPointer(event: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function hitDevice(event: PointerEvent): DeviceId | null {
    setPointer(event);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects([...deviceGroups.values()], true)[0];
    let target: Object3D | null = hit?.object ?? null;
    while (target) {
      const id: unknown = target.userData.deviceId;
      if (isDeviceId(id)) return id;
      target = target.parent;
    }
    return null;
  }

  function onPointerMove(event: PointerEvent): void {
    const hoveredDevice = hitDevice(event);
    canvas.classList.toggle('cursor-pointer', hoveredDevice !== null);
    canvas.classList.toggle('cursor-grab', hoveredDevice === null);
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    pointerDown = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: PointerEvent): void {
    if (event.button !== 0 || !pointerDown) return;
    const wasClick = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) < 6;
    pointerDown = null;
    if (!wasClick) return;
    const hit = hitDevice(event);
    setSelectedDevice(hit === selectedDevice ? null : hit);
    updateDevicePanel();
    updateDeviceHighlight(currentStep());
  }

  function onPointerLeave(): void {
    pointerDown = null;
    canvas.classList.remove('cursor-pointer');
    canvas.classList.add('cursor-grab');
  }

  function onContextLost(event: Event): void {
    event.preventDefault();
    activateFallback('The WebGL context was lost. Reload the page to try the 3D view again.');
  }

  function positionPacket(progress: number): void {
    if (!flowPacket || flowPoints.length < 2 || flowLength <= 0) return;
    let remaining = (progress % 1) * flowLength;
    for (let index = 1; index < flowPoints.length; index += 1) {
      const start = flowPoints[index - 1];
      const end = flowPoints[index];
      const segmentLength = start.distanceTo(end);
      if (remaining <= segmentLength) {
        flowPacket.position.copy(start).lerp(end, segmentLength === 0 ? 0 : remaining / segmentLength);
        return;
      }
      remaining -= segmentLength;
    }
    flowPacket.position.copy(flowPoints[flowPoints.length - 1]);
  }

  function shouldAnimate(): boolean {
    return rendererReady && inViewport && document.visibilityState === 'visible' && !disposed;
  }

  function syncAnimation(): void {
    if (shouldAnimate() && animationFrame === undefined) {
      animationFrame = requestAnimationFrame(animate);
    } else if (!shouldAnimate() && animationFrame !== undefined) {
      cancelAnimationFrame(animationFrame);
      animationFrame = undefined;
    }
  }

  function animate(now: number): void {
    animationFrame = undefined;
    if (!shouldAnimate()) return;

    if (now - lastFrameTime >= 1000 / MAX_FPS) {
      const delta = lastFrameTime === 0 ? 1 / MAX_FPS : Math.min((now - lastFrameTime) / 1000, 0.1);
      lastFrameTime = now;
      elapsed += delta;
      controls.update();
      positionPacket(elapsed * 0.42);
      try {
        renderer.render(scene, camera);
      } catch {
        activateFallback('3D rendering stopped unexpectedly. The device descriptions remain available.');
        return;
      }
    }
    animationFrame = requestAnimationFrame(animate);
  }

  function resize(): void {
    if (!rendererReady) return;
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (width <= 0 || height <= 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    renderer.setSize(width, height, false);
    controls.update();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    stopPlayback();
    if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    controls.dispose();
    clearFlow();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    renderer.dispose();
    selector.removeEventListener('change', onScenarioChange);
    modeToggle.removeEventListener('click', onModeToggle);
    previousButton.removeEventListener('click', onPrevious);
    playButton.removeEventListener('click', onPlayPause);
    nextButton.removeEventListener('click', onNext);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerLeave);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    deviceButtons.forEach((button) => button.removeEventListener('click', onDeviceButtonClick));
    deviceList.removeEventListener('keydown', onDeviceListKeydown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
  }

  function onScenarioChange(): void {
    setScenario(selector.value);
  }

  function onModeToggle(): void {
    patched = !patched;
    updatePanel();
  }

  function onPrevious(): void {
    setStep(stepIndex - 1);
  }

  function onNext(): void {
    setStep(stepIndex + 1);
  }

  function onPlayPause(): void {
    if (playbackTimer !== undefined) {
      stopPlayback();
      return;
    }
    playButton.textContent = 'Pause';
    playButton.setAttribute('aria-pressed', 'true');
    playbackTimer = window.setInterval(() => setStep(stepIndex + 1), 3600);
  }

  function onVisibilityChange(): void {
    if (document.visibilityState !== 'visible') stopPlayback();
    syncAnimation();
  }

  function onPageHide(event: PageTransitionEvent): void {
    if (!event.persisted) dispose();
  }

  function createFlowGround(): void {
    const floor = addMesh(
      scene,
      new PlaneGeometry(9, 3.2),
      new MeshStandardMaterial({ color: 0x111a22, metalness: 0.16, roughness: 0.78 }),
      [0, -0.055, 0],
    );
    floor.rotation.x = -Math.PI / 2;
  }

  const resizeObserver = new ResizeObserver(resize);
  const visibilityObserver = new IntersectionObserver((entries) => {
    inViewport = entries.some((entry) => entry.isIntersecting);
    syncAnimation();
  }, { rootMargin: '160px' });

  createFlowGround();
  resizeObserver.observe(wrap);
  visibilityObserver.observe(wrap);
  selector.addEventListener('change', onScenarioChange);
  modeToggle.addEventListener('click', onModeToggle);
  previousButton.addEventListener('click', onPrevious);
  playButton.addEventListener('click', onPlayPause);
  nextButton.addEventListener('click', onNext);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerLeave);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('webglcontextlost', onContextLost);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  rendererReady = true;
  fallback.hidden = true;
  canvas.removeAttribute('aria-hidden');
  canvas.tabIndex = 0;
  updatePanel();
  resize();
  syncAnimation();
}
