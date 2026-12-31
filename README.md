# 3D TechbyAnurag

Standalone interactive 3D vulnerability graph, built with Astro, Tailwind CSS,
and Three.js.

Live site: [https://visualize.techbyanurag.me](https://visualize.techbyanurag.me)

## Development

```sh
npm ci
npm run dev
npm run build
npx astro check
```

## Security and rendering

- Graph data is allowlist-validated, length-bounded, and limited to 32 nodes.
- Node labels, descriptions, and annotations are displayed with `textContent`; no HTML is
  parsed from graph data.
- GLTF/GLB loading and arbitrary remote model URLs are intentionally unsupported.
  The page makes no cross-origin model requests.
- The page's Content Security Policy restricts scripts, connections, frames, and
  objects to reduce injection and unexpected network activity.
- Nodes share instanced geometry, remain frustum-culled, and render at no more
  than 30 frames per second. Rendering pauses while the graph is offscreen or
  the browser tab is hidden.
- Orbit controls, pointer annotations, and keyboard navigation support desktop
  and mobile use.
