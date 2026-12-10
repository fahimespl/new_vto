import { del, put, list } from '@vercel/blob';

function getBlobToken() {
  return (
    process.env.BLOB_READ_WRITE_TOKEN ||
    process.env.vto_READ_WRITE_TOKEN ||
    process.env.VTO_READ_WRITE_TOKEN ||
    Object.entries(process.env).find(([k]) => k.toUpperCase().endsWith('_READ_WRITE_TOKEN'))?.[1] ||
    null
  );
}

export default async function handler(req, res) {
  // Set CORS headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { id } = req.body || req.query || {};

  if (!id) {
    return res.status(400).json({ error: 'Missing product id' });
  }

  const token = getBlobToken();

  if (!token) {
    return res.status(200).json({ success: true, localOnly: true });
  }

  try {
    let remoteCatalog = { earrings: [], necklaces: [], rings: [], bracelets: [] };
    const { blobs } = await list({ prefix: 'vto_catalog.json', token });
    let catBlob = blobs && blobs[0];

    if (catBlob) {
      const resp = await fetch(catBlob.url, { cache: 'no-store' });
      if (resp.ok) {
        remoteCatalog = await resp.json();
      }
    }

    // Find and delete the blobs if URLs belong to vercel blob
    const allProducts = [...(remoteCatalog.earrings || []), ...(remoteCatalog.necklaces || []), ...(remoteCatalog.rings || []), ...(remoteCatalog.bracelets || [])];
    const targetProduct = allProducts.find(p => p.id === id);

    if (targetProduct) {
      if (targetProduct.glb && targetProduct.glb.includes('blob.vercel-storage.com')) {
        try { await del(targetProduct.glb, { token }); } catch (e) { console.warn('Could not del glb blob:', e); }
      }
      if (targetProduct.thumb && targetProduct.thumb.includes('blob.vercel-storage.com')) {
        try { await del(targetProduct.thumb, { token }); } catch (e) { console.warn('Could not del thumb blob:', e); }
      }
    }

    remoteCatalog.earrings = (remoteCatalog.earrings || []).filter(p => p.id !== id);
    remoteCatalog.necklaces = (remoteCatalog.necklaces || []).filter(p => p.id !== id);
    remoteCatalog.rings = (remoteCatalog.rings || []).filter(p => p.id !== id);
    remoteCatalog.bracelets = (remoteCatalog.bracelets || []).filter(p => p.id !== id);

    // Save updated catalog to Vercel Blob
    await put('vto_catalog.json', JSON.stringify(remoteCatalog, null, 2), {
      access: 'public',
      token,
      addRandomSuffix: false,
      contentType: 'application/json',
    });

    return res.status(200).json({ success: true, id });
  } catch (err) {
    console.error('Failed to delete from Vercel Blob:', err);
    return res.status(500).json({ error: err.message || 'Failed to delete product' });
  }
}
