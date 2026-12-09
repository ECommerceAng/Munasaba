// Dev-server proxy for the AI API (ng serve only).
// The NVIDIA key is read from .env on this machine and added here, so it never reaches the browser.
// The NVIDIA API also blocks direct browser calls (no CORS), so the app must go through this proxy.
try {
  process.loadEnvFile('.env');
} catch {
  console.warn('[proxy] .env not found: AI features will fail. Copy .env.example to .env.');
}

module.exports = {
  '/ai-api': {
    target: 'https://integrate.api.nvidia.com',
    changeOrigin: true,
    secure: true,
    pathRewrite: { '^/ai-api': '/v1' },
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY ?? ''}` },
  },
};
