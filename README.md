# 3D TechbyAnurag

Standalone interactive 3D walkthroughs of computer and browser vulnerabilities,
built with Astro, Tailwind CSS, and Three.js.

Live site: [https://visualize.techbyanurag.me](https://visualize.techbyanurag.me)

## Development

```sh
npm ci
npm run dev
npm run build
npx astro check
```

## Walkthroughs and controls

- Select DOM-based XSS, IDOR/BOLA, or CSRF and compare vulnerable with patched flow.
- Use Prev, Play/Pause, and Next to step through the four-stage explanation.
- Drag to orbit, scroll or pinch to zoom, right-drag to pan, and click a device
  for its role in the selected scenario.

## Security and rendering

- Device models are procedural Three.js primitives; no external model assets or
  cross-origin model requests are used.
- Scenario text is rendered as text, and code examples are inert display-only
  strings. No payloads run and no network requests or data changes are made.
- The Content Security Policy restricts scripts, frames, and objects to the
  same origin and permits only the configured `PUBLIC_ASK_NOTES_URL` connection
  for shared published-note search.
- Rendering is capped at 30 frames per second and pauses while the scene is
  offscreen or the browser tab is hidden. Renderer resources are disposed when
  the page is left.
