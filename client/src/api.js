import axios from 'axios';
// Vercel injects the public Render API URL at build time. Local development
// leaves this unset and uses the /api proxy configured in vite.config.js.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 90000 });
export const errorText = e => e.response?.data?.error || 'Cannot reach NEON. Is the server running?';
