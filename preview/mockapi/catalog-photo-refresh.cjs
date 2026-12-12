// Explicit maintenance task for the illustrative MockAPI demo catalog.
// Run from the repository root. Secrets are read locally and never included in reports.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const productsUrl = 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1/products';
const categoriesUrl = 'https://6b185dcd024dcaf4a4c1502b.mockapi.io/api/v1/categories';
const auditFile = path.join(__dirname, 'catalog-photo-refresh-report.json');
let lastRequestAt = 0;
async function json(url, options) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, 450 - (Date.now() - lastRequestAt))));
    lastRequestAt = Date.now();
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(60000) });
    if (response.status === 429 && attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(5000, Math.max(1000, Number(response.headers.get('retry-after')) * 1000 || (attempt + 1) * 1500))));
      continue;
    }
    if (!response.ok) throw new Error(`Request failed (${response.status}): ${new URL(url).hostname}`);
    return response.json();
  }
}
async function uploadAssets(manifest) {
  const envText = await fs.readFile(path.join(root, '.env'), 'utf8');
  const env = Object.fromEntries([...envText.matchAll(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/gm)].map(([, k, v]) => [k, v.replace(/^(['"])(.*)\1$/, '$2')]));
  const cloud = env.CLOUDINARY_CLOUD_NAME, secret = env.CLOUDINARY_API_SECRET;
  if (!cloud || !secret || !env.CLOUDINARY_API_KEY) throw new Error('Cloudinary image hosting is not configured.');
  for (const asset of manifest.assets) {
    if (asset.url && asset.file) continue;
    const publicId = `munasaba-catalog-20261212/${asset.key}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHash('sha1').update(`overwrite=true&public_id=${publicId}&timestamp=${timestamp}${secret}`).digest('hex');
    const form = new FormData();
    form.set('file', new Blob([await fs.readFile(asset.source)], { type: 'image/png' }), `${asset.key}.png`);
    for (const [key, value] of Object.entries({ api_key: env.CLOUDINARY_API_KEY, timestamp, signature, public_id: publicId, overwrite: 'true' })) form.set(key, value);
    const uploaded = await json(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body: form });
    asset.url = uploaded.secure_url.replace('/image/upload/', '/image/upload/f_webp,q_auto:good,w_960,c_limit/');
    const response = await fetch(asset.url, { signal: AbortSignal.timeout(60000) });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error(`Image delivery failed: ${asset.key}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    asset.file = `public/images/catalog-${asset.key}.webp`;
    asset.bytes = bytes.length;
    await fs.writeFile(path.join(root, asset.file), bytes);
    await fs.writeFile(path.join(__dirname, 'catalog-generated-images.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log(`Hosted ${asset.key}: ${bytes.length} bytes`);
  }
}
async function migrate(manifest, plan) {
  const before = await json(productsUrl);
  const backupFile = path.join(__dirname, 'catalog-before-photo-refresh-20261212.json');
  try { await fs.writeFile(backupFile, JSON.stringify(before, null, 2) + '\n', { flag: 'wx' }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const categories = await json(categoriesUrl);
  for (const name of [...new Set(plan.items.filter((item) => item.name).map((item) => item.category))]) {
    if (categories.some((c) => c.type === 'product' && c.name === name && c.isActive)) continue;
    categories.push(await json(categoriesUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, type: 'product', isActive: true }) }));
  }
  const report = { generatedAt: new Date().toISOString(), updated: [], preserved: [], failures: [] };
  for (const item of plan.items) {
    const original = before.find((p) => p.id === item.id);
    if (!original) throw new Error(`Product ${item.id} no longer exists.`);
    const asset = manifest.assets.find((a) => a.key === item.asset);
    if (!asset?.url) throw new Error(`Missing hosted asset: ${item.asset}`);
    if (original.imageUrl === asset.url && original.images?.[0] === asset.url && (!item.name || original.name === item.name)) {
      report.updated.push({ id: item.id, name: original.name, image: asset.url, asset: asset.key, alreadyVerified: true });
      continue;
    }
    const changes = { imageUrl: asset.url, images: [asset.url] };
    if (item.name) {
      const category = categories.find((c) => c.type === 'product' && c.name === item.category && c.isActive);
      Object.assign(changes, { name: item.name, description: item.description, categoryId: category.id, category: category.name });
      // Remove only the old Faker prose; retain tracking or other structured fields.
      changes.specifications = { ...(typeof original.specifications === 'object' && original.specifications ? original.specifications : {}), productType: item.productType, photoUsage: 'AI-generated illustrative demo catalog photo' };
    }
    try {
      const current = await json(`${productsUrl}/${item.id}`);
      if (current.name !== original.name || current.companyId !== original.companyId) throw new Error('Record changed during preparation; review before overwriting.');
      await json(`${productsUrl}/${item.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes) });
      const verified = await json(`${productsUrl}/${item.id}`);
      const protectedFields = ['id','companyId','clientRequestId','createdAt','status','offerType','salePrice','dailyRentalPrice','weeklyRentalPrice','quantity','totalQuantity','soldQuantity','rentedQuantity','reservedQuantity','condition','location','availability','rentalTerms','deliveryFee','deposit'];
      for (const field of protectedFields) if (JSON.stringify(verified[field]) !== JSON.stringify(current[field])) throw new Error(`Unexpected change to ${field}`);
      if (verified.imageUrl !== asset.url || verified.images?.[0] !== asset.url || (item.name && verified.name !== item.name)) throw new Error('Saved image or name was not retained.');
      report.updated.push({ id: item.id, beforeName: original.name, name: verified.name, image: asset.url, asset: asset.key });
      console.log(`Updated and verified product ${item.id}: ${verified.name}`);
    } catch (error) { report.failures.push({ id: item.id, error: error.message }); console.error(`Product ${item.id}: ${error.message}`); }
    await fs.writeFile(auditFile, JSON.stringify(report, null, 2) + '\n');
  }
  report.preserved = before.filter((p) => !plan.items.some((item) => item.id === p.id)).map((p) => ({ id: p.id, name: p.name }));
  await fs.writeFile(auditFile, JSON.stringify(report, null, 2) + '\n');
  if (report.failures.length) process.exitCode = 1;
}
async function main() {
  const mode = process.argv[2];
  const manifest = JSON.parse(await fs.readFile(path.join(__dirname, 'catalog-generated-images.json'), 'utf8'));
  if (mode === 'upload') return uploadAssets(manifest);
  if (mode === 'apply') return migrate(manifest, JSON.parse(await fs.readFile(path.join(__dirname, 'catalog-photo-plan.json'), 'utf8')));
  throw new Error('Choose upload or apply explicitly.');
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
