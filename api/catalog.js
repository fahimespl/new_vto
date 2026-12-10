import { list } from '@vercel/blob';
import fs from 'fs';
import path from 'path';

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
  // Allow CORS
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  function classifyCategory(item) {
    const lower = ((item.name || '') + ' ' + (item.glb || '')).toLowerCase();
    if (lower.includes('necklace') || lower.includes('chain') || lower.includes('pendant') || lower.includes('choker')) {
      return 'necklace';
    }
    if (lower.includes('earring') || lower.includes('stud') || lower.includes('hoop')) {
      return 'earring';
    }
    if (lower.includes('ring') || lower.includes('band')) {
      return 'ring';
    }
    if (lower.includes('bracelet') || lower.includes('bangle') || lower.includes('wrist')) {
      return 'bracelet';
    }
    // Fallback to explicit category
    if (item.category === 'necklace') return 'necklace';
    if (item.category === 'ring') return 'ring';
    if (item.category === 'bracelet') return 'bracelet';
    return 'earring';
  }

  try {
    // 1. Load base catalog.json from repo
    let baseCatalog = { earrings: [], necklaces: [], rings: [], bracelets: [] };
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
    const rings = [...(baseCatalog.rings || [])].map(i => ({ ...i, category: 'ring' }));
    const bracelets = [...(baseCatalog.bracelets || [])].map(i => ({ ...i, category: 'bracelet' }));

    const token = getBlobToken();

    // 2. Fetch remote items from Vercel Blob if token is available
    if (token) {
      try {
        const { blobs } = await list({ prefix: 'vto_catalog.json', token });
        if (blobs && blobs.length > 0) {
          const remoteCatalogBlob = blobs[0];
          const response = await fetch(remoteCatalogBlob.url, { cache: 'no-store' });
          if (response.ok) {
            const remoteCatalog = await response.json();
            const allRemote = [...(remoteCatalog.earrings || []), ...(remoteCatalog.necklaces || []), ...(remoteCatalog.rings || []), ...(remoteCatalog.bracelets || [])];

            allRemote.forEach(item => {
              const cat = classifyCategory(item);
              item.category = cat;
              
              let target, others;
              if (cat === 'necklace') {
                target = necklaces;
                others = [earrings, rings, bracelets];
              } else if (cat === 'ring') {
                target = rings;
                others = [earrings, necklaces, bracelets];
              } else if (cat === 'bracelet') {
                target = bracelets;
                others = [earrings, necklaces, rings];
              } else {
                target = earrings;
                others = [necklaces, rings, bracelets];
              }

              // Ensure no duplicate in other lists
              others.forEach(list => {
                const idx = list.findIndex(p => p.id === item.id);
                if (idx !== -1) list.splice(idx, 1);
              });

              if (!target.some(p => p.id === item.id)) {
                target.unshift(item);
              }
            });
          }
        }
      } catch (blobErr) {
        console.warn('Error reading from Vercel Blob:', blobErr);
      }
    }

    return res.status(200).json({ earrings, necklaces, rings, bracelets, hasBlobStorage: Boolean(token) });
  } catch (error) {
    console.error('API /catalog error:', error);
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}
