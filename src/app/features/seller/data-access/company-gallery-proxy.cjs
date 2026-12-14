// Server-only company gallery photo upload. Loaded by the existing Angular development proxy.
// Same Cloudinary credentials as the equipment PDF upload; the secret never reaches the browser.
const { createHash, randomUUID } = require('node:crypto');
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SUPPLIER_ROLES = ['equipmentOwner', 'serviceProvider'];
const fail = (status, message) => Object.assign(new Error(message), { status });

/** JPEG, PNG and WebP files start with these bytes. */
function looksLikeImage(bytes) {
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  const webp =
    bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  return jpeg || png || webp;
}

function createCompanyGalleryHandler({ environment, credentials = process.env, request = fetch }) {
  const recentUploads = new Map();
  async function json(url) {
    const response = await request(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw fail(502, 'Could not verify the company account. Please retry.');
    return response.json();
  }
  async function verifyOwner(token, companyId) {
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
    // Pending companies can build their gallery before the admin approves them.
    if (
      !owner ||
      !SUPPLIER_ROLES.includes(owner.role) ||
      !['active', 'approved', 'pending', 'rejected'].includes(owner.status) ||
      (!identity.emailVerified && owner.emailVerified !== true)
    )
      throw fail(403, 'Only a verified company owner can upload gallery photos.');
    const company = await json(`${environment.apiUrls.companies}/${encodeURIComponent(companyId)}`);
    if (
      String(company.id) !== companyId ||
      String(company.ownerId) !== String(owner.id) ||
      company.status === 'suspended'
    )
      throw fail(403, 'This company does not belong to your account.');
    if ((company.gallery?.length ?? 0) >= 10)
      throw fail(409, 'Your gallery already has 10 photos. Delete one before adding more.');
    return identity.localId;
  }
  async function upload(companyId, bytes, type) {
    const cloud = credentials.CLOUDINARY_CLOUD_NAME;
    const key = credentials.CLOUDINARY_API_KEY;
    const secret = credentials.CLOUDINARY_API_SECRET;
    if (!/^[a-z0-9_-]+$/i.test(cloud || '') || !key || !secret)
      throw fail(
        503,
        'Cloudinary is not configured. Add its credentials to .env and restart the development server.',
      );
    const parameters = {
      public_id: `company-gallery/${companyId}/${randomUUID()}`,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const signature = createHash('sha1')
      .update(
        Object.entries(parameters)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, value]) => `${name}=${value}`)
          .join('&') + secret,
      )
      .digest('hex');
    const form = new FormData();
    form.set('file', new Blob([bytes], { type }), `gallery-${companyId}`);
    for (const [name, value] of Object.entries(parameters)) form.set(name, value);
    form.set('api_key', key);
    form.set('signature', signature);
    const response = await request(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw fail(502, 'Cloudinary could not upload the photo. Please retry.');
    const asset = await response.json();
    const url = new URL(asset.secure_url);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.startsWith(`/${cloud}/image/upload/`) ||
      asset.public_id !== parameters.public_id
    )
      throw fail(502, 'Cloudinary returned an invalid photo link.');
    return url.href;
  }
  return async function companyGalleryHandler(req, res) {
    let uid;
    let ownsUploadLock = false;
    try {
      if (req.method !== 'POST') throw fail(405, 'Use POST to upload a gallery photo.');
      if (new URL(req.url, 'http://localhost').pathname !== '/company-gallery-api')
        throw fail(404, 'Not found.');
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        throw fail(403, 'Upload the photo from your own application.');
      const token = /^Bearer ([\w.-]+)$/.exec(req.headers.authorization || '')?.[1];
      const companyId = req.headers['x-company-id'];
      const type = req.headers['content-type']?.split(';')[0];
      if (!token || token.length > 10000)
        throw fail(401, 'Sign in with your own verified account.');
      if (typeof companyId !== 'string' || !/^[\w-]{1,100}$/.test(companyId))
        throw fail(400, 'Create your company first.');
      if (!IMAGE_TYPES.includes(type)) throw fail(415, 'Choose JPEG, PNG or WebP image files.');
      if (Number(req.headers['content-length'] || 0) > MAX_IMAGE_BYTES)
        throw fail(413, 'The photo is too large.');
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > MAX_IMAGE_BYTES) throw fail(413, 'The photo is too large.');
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (!looksLikeImage(bytes)) throw fail(400, 'Choose JPEG, PNG or WebP image files.');
      uid = await verifyOwner(token, companyId);
      const now = Date.now();
      for (const [id, item] of recentUploads)
        if (item.until < now && !item.busy) recentUploads.delete(id);
      const limit = recentUploads.get(uid) || { count: 0, until: now + 60000, busy: false };
      if (limit.busy || limit.count >= 20)
        throw fail(429, 'Please wait a minute before uploading more photos.');
      limit.busy = true;
      limit.count++;
      recentUploads.set(uid, limit);
      ownsUploadLock = true;
      const url = await upload(companyId, bytes, type);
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
              : 'Could not upload the photo. Check your connection and retry.',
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
module.exports = { createCompanyGalleryHandler };
