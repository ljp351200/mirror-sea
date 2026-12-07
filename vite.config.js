import { defineConfig } from 'vite';

export default defineConfig({
  base: '/mirror-sea/',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three-core', test: /\/three\.core\.js$/ },
            { name: 'three-renderer', test: /\/three\.module\.js$/ },
          ],
        },
      },
    },
  },
});
