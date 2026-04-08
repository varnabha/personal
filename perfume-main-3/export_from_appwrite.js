#!/usr/bin/env node
/**
 * STEP 1 — Export all products from Appwrite
 * 
 * HOW TO RUN:
 *   1. Make sure Node.js is installed: node --version
 *   2. From your project folder: node export_from_appwrite.js
 *   3. It will create "products_export.json" in the same folder
 */

const APPWRITE_ENDPOINT   = 'https://fra.cloud.appwrite.io/v1';
const APPWRITE_PROJECT_ID = '69b3bf3c0025d8a05b28';
const APPWRITE_DATABASE_ID = '69b3c54b002196d96204';
const APPWRITE_COLLECTION_ID = 'products';
const APPWRITE_API_KEY = 'standard_1d600da673fae48a78afd9c0c6bb7e8f37d2ffce4376734ee28abfcea27c45315242bf96853885d43406d2fd54bb7a32d9273f5ea893cdcdced412397f467f42cf8f250a111993055cdb13d15b0e9218d9882216cc698a03f6cde69f11a923982cfca967cad09b003c127ecb7ef78c1488aeb877114b0d676d45c2756856436a';

const https = require('https');
const fs = require('fs');

function httpsGet(url, headers) {
    return new Promise((resolve, reject) => {
        const options = new URL(url);
        const req = https.request({
            hostname: options.hostname,
            path: options.pathname + options.search,
            method: 'GET',
            headers
        }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); }
                catch (e) { reject(new Error('Invalid JSON: ' + data)); }
            });
        });
        req.on('error', reject);
        req.end();
    });
}

async function exportProducts() {
    console.log('🔄 Exporting products from Appwrite...');

    const headers = {
        'X-Appwrite-Project': APPWRITE_PROJECT_ID,
        'X-Appwrite-Key': APPWRITE_API_KEY,
        'Content-Type': 'application/json'
    };

    const allProducts = [];
    let offset = 0;
    const pageSize = 100;
    let hasMore = true;

    while (hasMore) {
        const queryParams = [
            `queries[]=${encodeURIComponent(JSON.stringify({ method: 'limit', values: [pageSize] }))}`,
            `queries[]=${encodeURIComponent(JSON.stringify({ method: 'offset', values: [offset] }))}`,
            `queries[]=${encodeURIComponent(JSON.stringify({ method: 'orderDesc', attribute: '$createdAt' }))}`
        ].join('&');

        const url = `${APPWRITE_ENDPOINT}/databases/${APPWRITE_DATABASE_ID}/collections/${APPWRITE_COLLECTION_ID}/documents?${queryParams}`;

        const data = await httpsGet(url, headers);

        if (!data.documents || data.documents.length === 0) {
            hasMore = false;
        } else {
            allProducts.push(...data.documents);
            console.log(`  ✓ Fetched ${allProducts.length} products so far...`);
            if (data.documents.length < pageSize) {
                hasMore = false;
            } else {
                offset += pageSize;
            }
        }
    }

    // Clean up Appwrite metadata fields we don't need
    const cleaned = allProducts.map(doc => {
        const { $id, $createdAt, $updatedAt, $permissions, $collectionId, $databaseId, ...rest } = doc;
        
        // Normalize product_image_urls to actual array
        let imageUrls = rest.product_image_urls;
        if (typeof imageUrls === 'string') {
            try { imageUrls = JSON.parse(imageUrls); } catch (e) { imageUrls = imageUrls ? [imageUrls] : []; }
        }

        return {
            _appwrite_id: $id,              // keep for reference
            created_at: $createdAt,
            updated_at: $updatedAt,
            ...rest,
            product_image_urls: Array.isArray(imageUrls) ? imageUrls.filter(Boolean) : []
        };
    });

    const outputPath = './products_export.json';
    fs.writeFileSync(outputPath, JSON.stringify(cleaned, null, 2), 'utf8');

    console.log(`\n✅ Export complete! ${cleaned.length} products saved to ${outputPath}`);
    console.log('   Next step: run "node import_to_firebase.js"');
}

exportProducts().catch(err => {
    console.error('❌ Export failed:', err.message);
    process.exit(1);
});
