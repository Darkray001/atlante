import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'editor-vendor': [
            '@tiptap/react', '@tiptap/starter-kit', '@tiptap/extension-link', '@tiptap/extension-placeholder',
            '@tiptap/extension-image', '@tiptap/extension-table', '@tiptap/extension-table-row',
            '@tiptap/extension-table-header', '@tiptap/extension-table-cell',
            'prosemirror-state', 'prosemirror-view', 'prosemirror-model', 'prosemirror-transform',
            'prosemirror-commands', 'prosemirror-history', 'prosemirror-keymap', 'prosemirror-schema-list',
            'prosemirror-gapcursor', 'prosemirror-dropcursor', 'prosemirror-inputrules', 'prosemirror-tables',
          ],
          'data-vendor': ['dexie', 'zustand', 'jszip'],
        },
      },
    },
  },
});
