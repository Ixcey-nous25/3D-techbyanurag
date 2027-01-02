export const site = {
  activeSection: 'visualizations',
  modules: {
    home: 'https://techbyanurag.me/',
    architecture: 'https://techbyanurag.me/architecture',
    visualizations: 'https://visualize.techbyanurag.me/',
    notes: 'https://notes.techbyanurag.me/',
  },
} as const;

export function isOwnDomain(href: string): boolean {
  try {
    const hostname = new URL(href, site.modules.visualizations).hostname.toLowerCase();
    return hostname === 'techbyanurag.me' || hostname.endsWith('.techbyanurag.me');
  } catch {
    return false;
  }
}
