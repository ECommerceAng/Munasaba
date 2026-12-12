// Server-only report upload handler. Loaded by the existing Angular development proxy.
const { createHash } = require('node:crypto');
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const fail = (status, message) => Object.assign(new Error(message), { status });
function reportUrlFor(cloud, publicId, previousUrl) {
  const path = `/${cloud}/raw/upload/fl_attachment/`;
  if (!previousUrl) return `https://res.cloudinary.com${path}v1/${publicId}`;
  try {
    const previous = new URL(previousUrl);
    if (
      previous.protocol === 'https:' &&
      previous.hostname === 'res.cloudinary.com' &&
      !previous.username &&
      !previous.password &&
      !previous.search &&
      !previous.hash &&
      previous.pathname.replace(/\/v\d+\//, '/') === path + publicId
    )
      return previous.href;
  } catch {
    /* Do not replace a printed label's malformed or unrelated destination. */
  }
  throw fail(
    409,
    'This report link is not managed by this Cloudinary account. Its printed QR was kept unchanged.',
  );
}

function createEquipmentPdfHandler({ environment, credentials = process.env, request = fetch }) {
  const recentUploads = new Map();
  async function json(url, options = {}) {
    const response = await request(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw fail(502, 'Could not verify the equipment account. Please retry.');
    return response.json();
  }
  async function ownerFor(token, productId) {
    // Google validates the existing sign-in token; no Firebase admin access is needed.
    let claims;
    try {
      claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    } catch {
      throw fail(401, 'Sign in with your own verified account.');
    }
    if (
      claims.aud !== environment.firebase.projectId ||
      claims.iss !== `https://securetoken.google.com/${environment.firebase.projectId}`
    )
      throw fail(401, 'Sign in with your own verified account.');
    const identityResponse = await request(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${environment.firebase.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!identityResponse.ok) throw fail(401, 'Sign in with your own verified account.');
    const identity = (await identityResponse.json()).users?.[0];
    if (!identity?.localId || identity.localId !== claims.sub || identity.disabled)
      throw fail(401, 'Sign in with your own verified account.');
    const users = await json(
      `${environment.apiUrls.users}?firebaseUid=${encodeURIComponent(identity.localId)}`,
    );
    const owner = users.find((user) => user.firebaseUid === identity.localId);
    if (
      !owner ||
      owner.role !== 'equipmentOwner' ||
      !['active', 'approved'].includes(owner.status) ||
      (!identity.emailVerified && owner.emailVerified !== true)
    )
      throw fail(403, 'Only an active verified equipment owner can upload equipment reports.');
    const product = await json(`${environment.apiUrls.products}/${encodeURIComponent(productId)}`);
    const company = await json(
      `${environment.apiUrls.companies}/${encodeURIComponent(product.companyId)}`,
    );
    if (
      String(product.id) !== productId ||
      String(company.id) !== String(product.companyId) ||
      String(company.ownerId) !== String(owner.id) ||
      company.status !== 'approved'
    )
      throw fail(403, 'This product does not belong to your approved company.');
    return { uid: identity.localId, product };
  }
  async function upload(uid, productId, bytes, product) {
    const cloud = credentials.CLOUDINARY_CLOUD_NAME;
    const key = credentials.CLOUDINARY_API_KEY;
    const secret = credentials.CLOUDINARY_API_SECRET;
    if (!/^[a-z0-9_-]+$/i.test(cloud || '') || !key || !secret)
      throw fail(
        503,
        'Cloudinary is not configured. Add its credentials to .env and restart the development server.',
      );
    const parameters = {
      invalidate: 'true',
      overwrite: 'true',
      public_id: `equipment-reports/${encodeURIComponent(uid)}/${productId}.pdf`,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const reportUrl = reportUrlFor(
      cloud,
      parameters.public_id,
      product.specifications?._inventoryTracking?.reportUrl,
    );
    const signature = createHash('sha1')
      .update(
        Object.entries(parameters)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, value]) => `${name}=${value}`)
          .join('&') + secret,
      )
      .digest('hex');
    const form = new FormData();
    form.set('file', new Blob([bytes], { type: 'application/pdf' }), `equipment-${productId}.pdf`);
    for (const [name, value] of Object.entries(parameters)) form.set(name, value);
    form.set('api_key', key);
    form.set('signature', signature);
    const response = await request(`https://api.cloudinary.com/v1_1/${cloud}/raw/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw fail(502, 'Cloudinary could not upload the equipment PDF. Please retry.');
    const asset = await response.json();
    const url = new URL(asset.secure_url);
    const expected = `/${cloud}/raw/upload/`;
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.startsWith(expected) ||
      asset.public_id !== parameters.public_id
    )
      throw fail(502, 'Cloudinary returned an invalid equipment PDF link.');
    const currentVersionUrl = new URL(url);
    currentVersionUrl.pathname = currentVersionUrl.pathname.replace(
      expected,
      `${expected}fl_attachment/`,
    );
    const download = await request(currentVersionUrl.href, {
      method: 'HEAD',
      signal: AbortSignal.timeout(15000),
    });
    if (
      !download.ok ||
      !download.headers.get('content-disposition')?.toLowerCase().includes('attachment')
    )
      throw fail(
        502,
        'The PDF was uploaded, but Cloudinary PDF downloads are blocked. Enable Allow delivery of PDF and ZIP files in Cloudinary Security settings.',
      );
    return reportUrl;
  }
  return async function equipmentPdfHandler(req, res) {
    let uid;
    let ownsUploadLock = false;
    try {
      if (req.method !== 'POST') throw fail(405, 'Use POST to upload an equipment PDF.');
      if (new URL(req.url, 'http://localhost').pathname !== '/equipment-pdf-api')
        throw fail(404, 'Not found.');
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        throw fail(403, 'Upload the report from your own application.');
      const token = /^Bearer ([\w.-]+)$/.exec(req.headers.authorization || '')?.[1];
      const productId = req.headers['x-equipment-product'];
      if (!token || token.length > 10000)
        throw fail(401, 'Sign in with your own verified account.');
      if (typeof productId !== 'string' || !/^[\w-]{1,100}$/.test(productId))
        throw fail(400, 'Select valid equipment first.');
      if (req.headers['content-type']?.split(';')[0] !== 'application/pdf')
        throw fail(415, 'Upload an equipment PDF only.');
      if (Number(req.headers['content-length'] || 0) > MAX_PDF_BYTES)
        throw fail(413, 'The equipment PDF is too large.');
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > MAX_PDF_BYTES) throw fail(413, 'The equipment PDF is too large.');
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (bytes.subarray(0, 5).toString() !== '%PDF-')
        throw fail(400, 'Generate a valid equipment PDF first.');
      const ownership = await ownerFor(token, productId);
      uid = ownership.uid;
      const now = Date.now();
      for (const [id, item] of recentUploads)
        if (item.until < now && !item.busy) recentUploads.delete(id);
      const limit = recentUploads.get(uid) || { count: 0, until: now + 60000, busy: false };
      if (limit.busy || limit.count >= 10)
        throw fail(429, 'Please wait before preparing another equipment PDF.');
      limit.busy = true;
      limit.count++;
      recentUploads.set(uid, limit);
      ownsUploadLock = true;
      const url = await upload(uid, productId, bytes, ownership.product);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ url }));
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(error.status || 502, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            message: error.status
              ? error.message
              : 'Could not upload the equipment PDF. Check your connection and retry.',
          }),
        );
      }
    } finally {
      if (ownsUploadLock) recentUploads.get(uid).busy = false;
    }
    // Vite skips forwarding when the bypass returns a string and the response is complete.
    return req.url;
  };
}
module.exports = { createEquipmentPdfHandler };
