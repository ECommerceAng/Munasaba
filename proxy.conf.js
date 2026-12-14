// Dev-server proxy for the AI API (ng serve only).
// The NVIDIA key is read from .env on this machine and added here, so it never reaches the browser.
// The NVIDIA API also blocks direct browser calls (no CORS), so the app must go through this proxy.
try {
  process.loadEnvFile('.env');
} catch {
  console.warn(
    '[proxy] NVIDIA .env is not configured. Local equipment AI uses Ollama independently.',
  );
}

const {
  createEquipmentPdfHandler,
} = require('./src/app/features/ai/data-access/equipment-pdf-proxy.cjs');
const {
  createCompanyGalleryHandler,
} = require('./src/app/features/seller/data-access/company-gallery-proxy.cjs');
const { environment } = require('./src/environments/environment.ts');

module.exports = {
  '/equipment-pdf-api': {
    target: 'http://127.0.0.1',
    bypass: createEquipmentPdfHandler({ environment }),
  },
  '/company-gallery-api': {
    target: 'http://127.0.0.1',
    bypass: createCompanyGalleryHandler({ environment }),
  },
  '/ollama-api': {
    target: 'http://127.0.0.1:11434',
    changeOrigin: true,
    pathRewrite: { '^/ollama-api': '/api' },
    timeout: 180000,
    proxyTimeout: 180000,
  },
  '/ai-api': {
    target: 'https://integrate.api.nvidia.com',
    changeOrigin: true,
    secure: true,
    pathRewrite: { '^/ai-api': '/v1' },
    timeout: 180000,
    proxyTimeout: 180000,
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY ?? ''}` },
  },
  // NVIDIA image generation (same key, different host).
  '/ai-image': {
    target: 'https://ai.api.nvidia.com',
    changeOrigin: true,
    secure: true,
    pathRewrite: { '^/ai-image': '/v1/genai' },
    headers: {
      Authorization: `Bearer ${process.env.NVIDIA_API_KEY ?? ''}`,
      Accept: 'application/json',
    },
  },
};
