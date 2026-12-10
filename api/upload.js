import { put, list } from '@vercel/blob';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb',
    },
  },
};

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
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { id, name, category, glbBase64, thumbBase64, filename } = req.body || {};

  if (!id || !name || !glbBase64) {
    return res.status(400).json({ error: 'Missing required parameters: id, name, and glbBase64' });
  }

  let cleanCategory = (category === 'necklace') ? 'necklace' : (category === 'ring') ? 'ring' : (category === 'bracelet') ? 'bracelet' : 'earring';
  const checkName = ((name || '') + ' ' + (filename || '')).toLowerCase();
  if (checkName.includes('necklace') || checkName.includes('chain') || checkName.includes('pendant') || checkName.includes('choker')) {
    cleanCategory = 'necklace';
  } else if (checkName.includes('earring') || checkName.includes('stud') || checkName.includes('hoop')) {
    cleanCategory = 'earring';
  } else if (checkName.includes('ring') || checkName.includes('band')) {
    cleanCategory = 'ring';
  } else if (checkName.includes('bracelet') || checkName.includes('bangle') || checkName.includes('wrist')) {
    cleanCategory = 'bracelet';
  }
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const token = getBlobToken();

  // If no Vercel Blob token configured, signal client to use local fallback
  if (!token) {
    return res.status(200).json({
      success: false,
      fallback: true,
      category: cleanCategory,
      message: 'Vercel Blob storage is not connected (READ_WRITE_TOKEN missing). Saving locally in your browser.'
    });
  }

  try {
    // 1. Upload .glb model buffer
    const glbBuffer = Buffer.from(glbBase64, 'base64');
    const safeGlbName = `models/${cleanCategory}/${cleanId}_${Date.now()}.glb`;
    const glbBlob = await put(safeGlbName, glbBuffer, {
      access: 'public',
      token,
      contentType: 'model/gltf-binary',
    });

    // 2. Upload thumbnail if present
    let thumbUrl = '';
    if (thumbBase64) {
      const cleanThumbBase64 = thumbBase64.replace(/^data:image\/\w+;base64,/, '');
      const thumbBuffer = Buffer.from(cleanThumbBase64, 'base64');
      const safeThumbName = `thumbs/${cleanCategory}/${cleanId}_${Date.now()}.png`;
      const thumbBlob = await put(safeThumbName, thumbBuffer, {
        access: 'public',
        token,
        contentType: 'image/png',
      });
      thumbUrl = thumbBlob.url;
    }

    const newProduct = {
      id: cleanId,
      name: name.trim(),
      category: cleanCategory,
      glb: glbBlob.url,
      thumb: thumbUrl,
      isCustom: true,
      dateAdded: Date.now(),
    };

    // 3. Atomically update central vto_catalog.json in Vercel Blob
    let remoteCatalog = { earrings: [], necklaces: [], rings: [], bracelets: [] };
    try {
      const { blobs } = await list({ prefix: 'vto_catalog.json', token });
      if (blobs && blobs.length > 0) {
        const catBlob = blobs[0];
        const resp = await fetch(catBlob.url, { cache: 'no-store' });
        if (resp.ok) {
          remoteCatalog = await resp.json();
        }
      }
    } catch (e) {
      console.warn('Could not read existing remote catalog, creating new:', e);
    }

    const listKey = cleanCategory === 'necklace' ? 'necklaces' : cleanCategory === 'ring' ? 'rings' : cleanCategory === 'bracelet' ? 'bracelets' : 'earrings';
    remoteCatalog[listKey] = (remoteCatalog[listKey] || []).filter(p => p.id !== newProduct.id);
    remoteCatalog[listKey].unshift(newProduct);

    // Save updated catalog to Vercel Blob
    await put('vto_catalog.json', JSON.stringify(remoteCatalog, null, 2), {
      access: 'public',
      token,
      addRandomSuffix: false,
      contentType: 'application/json',
    });

    return res.status(200).json({
      success: true,
      product: newProduct,
    });
  } catch (err) {
    console.error('Failed to upload to Vercel Blob:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to upload to Vercel Blob storage',
    });
  }
}
