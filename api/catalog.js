import { list } from '@vercel/blob';
import fs from 'fs';
import path from 'path';

export default async function handler(req, res) {
  // Allow CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    // 1. Load base catalog.json from repo
    let baseCatalog = { earrings: [], necklaces: [] };
    try {
      const catalogPath = path.join(process.cwd(), 'catalog.json');
      if (fs.existsSync(catalogPath)) {
        const fileData = fs.readFileSync(catalogPath, 'utf8');
        baseCatalog = JSON.parse(fileData);
      }
    } catch (e) {
      console.warn('Could not read base catalog.json:', e);
    }

    const earrings = [...(baseCatalog.earrings || [])].map(i => ({ ...i, category: 'earring' }));
    const necklaces = [...(baseCatalog.necklaces || [])].map(i => ({ ...i, category: 'necklace' }));

    // 2. Fetch remote items from Vercel Blob if token is available
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const { blobs } = await list({ prefix: 'vto_catalog.json' });
        if (blobs && blobs.length > 0) {
          const remoteCatalogBlob = blobs[0];
          const response = await fetch(remoteCatalogBlob.url, { cache: 'no-store' });
          if (response.ok) {
            const remoteCatalog = await response.json();
            const remoteEarrings = remoteCatalog.earrings || [];
            const remoteNecklaces = remoteCatalog.necklaces || [];

            remoteEarrings.forEach(item => {
              if (!earrings.some(p => p.id === item.id)) {
                earrings.unshift(item);
              }
            });

            remoteNecklaces.forEach(item => {
              if (!necklaces.some(p => p.id === item.id)) {
                necklaces.unshift(item);
              }
            });
          }
        }
      } catch (blobErr) {
        console.warn('Error reading from Vercel Blob:', blobErr);
      }
    }

    return res.status(200).json({ earrings, necklaces, hasBlobStorage: Boolean(process.env.BLOB_READ_WRITE_TOKEN) });
  } catch (error) {
    console.error('API /catalog error:', error);
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
