import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    sveltekit({
      // The start file sets the adapter's own settings, so a stray PORT or ORIGIN on the machine has no effect.
      adapter: adapter({ envPrefix: 'FEDIVAN_INTERNAL_' }),
      csp: {
        directives: {
          'default-src': ['self'],
          'script-src': ['self'],
          'style-src': ['self'],
          // Media load straight from each network. `blob:` and `connect-src` are what hls.js needs.
          'img-src': ['self', 'data:', 'https:'],
          'media-src': ['self', 'blob:', 'https:'],
          'connect-src': ['self', 'https:'],
          'worker-src': ['self', 'blob:'],
          'object-src': ['none'],
          'base-uri': ['none'],
          // Chrome applies this to the redirect that leads to a network's sign-in page.
          'form-action': ['self', 'https:'],
          'frame-ancestors': ['none']
        }
      }
    })
  ]
});
