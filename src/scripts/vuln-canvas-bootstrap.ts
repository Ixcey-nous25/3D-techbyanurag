const initializeSimulation = (): void => {
  const root = document.getElementById('vuln-simulation');
  if (!(root instanceof HTMLElement) || root.dataset.bootstrapReady === 'true') return;

  const wrap = root.querySelector<HTMLElement>('[data-vuln-canvas-wrap]');
  const canvas = root.querySelector<HTMLCanvasElement>('#vuln-canvas');
  const flowStatus = root.querySelector<HTMLElement>('#flow-status');
  const selector = root.querySelector<HTMLSelectElement>('#scenario-select');
  if (!wrap || !canvas || !flowStatus || !selector) {
    console.error('The vulnerability simulation markup is incomplete.');
    return;
  }
  root.dataset.bootstrapReady = 'true';

  const requestedScenario = new URLSearchParams(window.location.search).get('scenario');
  if (
    requestedScenario &&
    [...selector.options].some((option) => option.value === requestedScenario)
  ) {
    selector.value = requestedScenario;
  }

  const loadSimulation = async (): Promise<void> => {
    try {
      const { mountVulnerabilitySimulation } = await import('./vuln-canvas');
      mountVulnerabilitySimulation(root, wrap, canvas);
    } catch (error) {
      console.error('Unable to load the vulnerability simulation.', error);
      flowStatus.textContent = 'Visualization failed to load. Device descriptions remain available.';
    }
  };

  if (!('IntersectionObserver' in window)) {
    void loadSimulation();
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    void loadSimulation();
  }, { rootMargin: '200px' });
  observer.observe(wrap);
};

document.addEventListener('astro:page-load', initializeSimulation);
initializeSimulation();
