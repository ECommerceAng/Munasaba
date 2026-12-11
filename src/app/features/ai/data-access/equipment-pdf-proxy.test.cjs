const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const { createEquipmentPdfHandler } = require('./equipment-pdf-proxy.cjs');
const environment = {
  firebase: { projectId: 'test-project', apiKey: 'public-test-key' },
  apiUrls: {
    users: 'https://example.test/users',
    companies: 'https://example.test/companies',
    products: 'https://example.test/products',
  },
};
const credentials = {
  CLOUDINARY_CLOUD_NAME: 'test-cloud',
  CLOUDINARY_API_KEY: '123',
  CLOUDINARY_API_SECRET: 'server-only-test-secret',
};
const token = `header.${Buffer.from(JSON.stringify({ aud: 'test-project', iss: 'https://securetoken.google.com/test-project', sub: 'uid-26' })).toString('base64url')}.signature`;
const pdf = '%PDF-1.7\nequipment report';

async function fixture(t, overrides = {}) {
  const calls = [];
  let version = 1;
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    if (String(url).includes('identitytoolkit'))
      return Response.json(
        overrides.identity || { users: [{ localId: 'uid-26', emailVerified: true }] },
        { status: overrides.identityStatus || 200 },
      );
    if (String(url).includes('/users?'))
      return Response.json([
        {
          id: '26',
          firebaseUid: 'uid-26',
          role: 'equipmentOwner',
          status: 'active',
          ...overrides.owner,
        },
      ]);
    if (String(url).endsWith('/products/70'))
      return Response.json({ id: '70', companyId: '5', ...overrides.product });
    if (String(url).endsWith('/companies/5'))
      return Response.json({ id: '5', ownerId: '26', status: 'approved', ...overrides.company });
    if (String(url).startsWith('https://api.cloudinary.com'))
      return Response.json({
        public_id: 'equipment-reports/uid-26/70.pdf',
        secure_url: `https://res.cloudinary.com/test-cloud/raw/upload/v${version++}/equipment-reports/uid-26/70.pdf`,
      });
    if (String(url).startsWith('https://res.cloudinary.com'))
      return new Response(null, {
        status: overrides.downloadStatus || 200,
        headers: { 'content-disposition': 'attachment; filename=equipment.pdf' },
      });
    throw new Error('Unexpected outbound request');
  };
  const handler = createEquipmentPdfHandler({ environment, credentials, request });
  const server = createServer((req, res) => void handler(req, res));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (options = {}) =>
    fetch(`${base}/equipment-pdf-api`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        Authorization: `Bearer ${token}`,
        'X-Equipment-Product': '70',
        ...options.headers,
      },
      body: options.body ?? pdf,
    });
  return { send, calls };
}
test('uploads a verified owner PDF with a server signature and returns a checked attachment URL', async (t) => {
  const { send, calls } = await fixture(t);
  const response = await send();
  assert.equal(response.status, 200);
  assert.match((await response.json()).url, /\/raw\/upload\/fl_attachment\//);
  const form = calls.find((c) => String(c.url).startsWith('https://api.cloudinary.com')).options
    .body;
  const expected = createHash('sha1')
    .update(
      `invalidate=true&overwrite=true&public_id=equipment-reports/uid-26/70.pdf&timestamp=${form.get('timestamp')}${credentials.CLOUDINARY_API_SECRET}`,
    )
    .digest('hex');
  assert.equal(form.get('signature'), expected);
  assert.equal(form.get('file').type, 'application/pdf');
  assert.equal(await form.get('file').text(), pdf);
  assert.equal(form.get('api_secret'), null);
  assert.equal(form.get('invalidate'), 'true');
  assert.equal(calls.at(-1).options.method, 'HEAD');
});
test('keeps the same new-label URL across repeated overwrites with different asset versions', async (t) => {
  const { send } = await fixture(t);
  const first = await (await send()).json();
  const second = await (await send({ body: '%PDF-1.7\nupdated equipment' })).json();
  assert.equal(first.url, second.url);
  assert.match(first.url, /\/fl_attachment\/v1\//);
});
test('preserves an already printed versioned QR URL exactly across repeated updates', async (t) => {
  const previous =
    'https://res.cloudinary.com/test-cloud/raw/upload/fl_attachment/v1796998710/equipment-reports/uid-26/70.pdf';
  const { send } = await fixture(t, {
    product: { specifications: { _inventoryTracking: { reportUrl: previous } } },
  });
  assert.equal((await (await send()).json()).url, previous);
  assert.equal((await (await send({ body: '%PDF-1.7\nupdated equipment' })).json()).url, previous);
});
test('does not overwrite or redirect a printed QR belonging to another report', async (t) => {
  const { send, calls } = await fixture(t, {
    product: {
      specifications: {
        _inventoryTracking: {
          reportUrl:
            'https://res.cloudinary.com/test-cloud/raw/upload/fl_attachment/v1/another.pdf',
        },
      },
    },
  });
  assert.equal((await send()).status, 409);
  assert.equal(
    calls.some((c) => String(c.url).includes('api.cloudinary.com')),
    false,
  );
});
test('rejects missing authentication without contacting Cloudinary', async (t) => {
  const { send, calls } = await fixture(t);
  assert.equal((await send({ headers: { Authorization: '' } })).status, 401);
  assert.equal(calls.length, 0);
});
test('rejects an invalid Firebase token based on Googles response', async (t) => {
  const { send, calls } = await fixture(t, { identityStatus: 400 });
  assert.equal((await send()).status, 401);
  assert.equal(calls.length, 1);
});
test('rejects another company and non-equipment roles before upload', async (t) => {
  for (const overrides of [{ company: { ownerId: '27' } }, { owner: { role: 'customer' } }]) {
    const { send, calls } = await fixture(t, overrides);
    assert.equal((await send()).status, 403);
    assert.equal(
      calls.some((c) => String(c.url).includes('cloudinary')),
      false,
    );
  }
});
test('rejects arbitrary files and wrong content types before upload', async (t) => {
  const { send, calls } = await fixture(t);
  assert.equal((await send({ body: '<html>not a PDF</html>' })).status, 400);
  assert.equal((await send({ headers: { 'Content-Type': 'text/html' } })).status, 415);
  assert.equal(calls.length, 0);
});
test('does not return a QR link when Cloudinary blocks downloading the uploaded file', async (t) => {
  const { send } = await fixture(t, { downloadStatus: 401 });
  const response = await send();
  assert.equal(response.status, 502);
  const result = await response.json();
  assert.match(result.message, /Allow delivery of PDF and ZIP files/);
  assert.equal(result.url, undefined);
});
test('rejects cross-origin upload requests', async (t) => {
  const { send, calls } = await fixture(t);
  assert.equal((await send({ headers: { Origin: 'https://unrelated.example' } })).status, 403);
  assert.equal(calls.length, 0);
});
