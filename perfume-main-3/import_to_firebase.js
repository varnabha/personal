#!/usr/bin/env node
/**
 * STEP 2 — Import products from Appwrite export into Firebase Firestore
 *
 * PREREQUISITES:
 *   npm install firebase-admin
 *
 * HOW TO RUN:
 *   1. Go to Firebase Console → Project Settings → Service Accounts
 *   2. Click "Generate new private key" → download the JSON file
 *   3. Save it as "firebase-service-account.json" in THIS folder (perfume-main-3/)
 *   4. Run: node import_to_firebase.js
 *
 * The script will:
 *   - Read products_export.json
 *   - Import each product as a Firestore document in the "products" collection
 *   - Preserve original Appwrite IDs as reference (new Firestore IDs are auto-generated)
 */

const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// ── 1. Firebase Project ID ──────────────────────────────────────────────────
//    Change 'YOUR_PROJECT_ID' to your actual Firebase project ID
const FIREBASE_PROJECT_ID = 'YOUR_PROJECT_ID';

// ── 2. Firestore collection name ────────────────────────────────────────────
const COLLECTION = 'products';

// ── 3. Path to service account JSON ─────────────────────────────────────────
const SERVICE_ACCOUNT_PATH = './firebase-service-account.json';

// ── 4. Path to Appwrite export ───────────────────────────────────────────────
const EXPORT_FILE = './products_export.json';

// ─── Init ────────────────────────────────────────────────────────────────────

if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) {
    console.error(`❌ Service account file not found: ${SERVICE_ACCOUNT_PATH}`);
    console.error('   Download it from Firebase Console → Project Settings → Service Accounts → Generate new private key');
    process.exit(1);
}

if (!fs.existsSync(EXPORT_FILE)) {
    console.error(`❌ Export file not found: ${EXPORT_FILE}`);
    console.error('   Run "node export_from_appwrite.js" first');
    process.exit(1);
}

const serviceAccount = require(path.resolve(SERVICE_ACCOUNT_PATH));

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: FIREBASE_PROJECT_ID
});

const db = admin.firestore();

// ─── Import Logic ─────────────────────────────────────────────────────────────

async function importProducts() {
    console.log('🔥 Starting Firebase import...\n');

    const products = JSON.parse(fs.readFileSync(EXPORT_FILE, 'utf8'));
    console.log(`📦 Found ${products.length} products to import\n`);

    const batchSize = 400; // Firestore batch limit is 500 writes
    let imported = 0;
    let errors = 0;

    for (let i = 0; i < products.length; i += batchSize) {
        const chunk = products.slice(i, i + batchSize);
        const batch = db.batch();

        for (const product of chunk) {
            const docRef = db.collection(COLLECTION).doc(); // auto-generated ID

            // Map fields from Appwrite export to Firestore
            const firestoreDoc = {
                product_name:       product.product_name       || '',
                category:           product.category           || 'uncategorized',
                main_price:         Number(product.main_price) || 0,
                discount_price:     product.discount_price ? Number(product.discount_price) : null,
                stock_quantity:     Number(product.stock_quantity) || 0,
                short_description:  product.short_description  || '',
                product_image_url:  product.product_image_url  || '',
                product_image_urls: Array.isArray(product.product_image_urls) ? product.product_image_urls : [],
                colour_options:     Array.isArray(product.colour_options) ? product.colour_options : [],
                product_tags:       Array.isArray(product.product_tags) ? product.product_tags : [],
                featured:           Boolean(product.featured),
                badge:              product.badge              || '',
                product_colour:     product.product_colour     || '',
                box:                product.box                || 'without box',
                box_price:          Number(product.box_price)  || 0,
                status:             product.status             || 'active',
                _appwrite_id:       product._appwrite_id       || '',  // reference only
                createdAt:          product.created_at
                                        ? admin.firestore.Timestamp.fromDate(new Date(product.created_at))
                                        : admin.firestore.FieldValue.serverTimestamp(),
                updatedAt:          admin.firestore.FieldValue.serverTimestamp()
            };

            batch.set(docRef, firestoreDoc);
            imported++;
        }

        try {
            await batch.commit();
            console.log(`  ✓ Imported ${Math.min(i + batchSize, products.length)} / ${products.length}`);
        } catch (err) {
            console.error(`  ❌ Batch error:`, err.message);
            errors += chunk.length;
        }
    }

    console.log(`\n✅ Import complete!`);
    console.log(`   Imported: ${imported - errors} products`);
    if (errors > 0) console.log(`   Errors:   ${errors} products`);
    console.log(`\n🎉 Open Firebase Console → Firestore → "products" collection to verify`);
    console.log(`   https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore`);

    process.exit(0);
}

importProducts().catch(err => {
    console.error('❌ Import failed:', err.message);
    process.exit(1);
});
