import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({base:'/colispret/',plugins:[react()],build:{target:'es2022'}});
