// Storeify Watches - Firebase Integration Module with Cache Management
// Drop-in replacement for appwrite.js — same public API

// ── Firebase SDK (loaded via <script type="module"> in HTML) ──────────────
// This file expects the Firebase app to already be initialized.
// The global `window._firebaseApp`, `window._firestore`, and `window._storage`
// are set by the inline init block in each HTML page.

class FirebaseDB {
    constructor() {
        // Firestore + Storage references are set globally by the HTML init block
        this.db = window._firestore;
        this.storage = window._storage;
        this.productsCollectionId = CONFIG.firebase.productsCollectionId;

        // Cache configuration (identical to previous Appwrite version)
        this.cacheConfig = {
            enabled: true,
            defaultTTL: 5 * 60 * 1000,
            productsKey: 'cached_products',
            productPrefix: 'cached_product_',
            categoryCountsKey: 'cached_category_counts',
            lastFetchKey: 'last_fetch_time',
            dataVersionKey: 'products_data_version'
        };

        this.currentDataVersion = this.getDataVersion();
        this.initCacheCleanup();

        // Retry until Firebase is ready (async init)
        if (!this.db) {
            const maxWait = 5000;
            const step = 100;
            let waited = 0;
            const interval = setInterval(() => {
                if (window._firestore) {
                    this.db = window._firestore;
                    this.storage = window._storage;
                    clearInterval(interval);
                    console.log('FirebaseDB: connected to Firestore');
                } else if (waited >= maxWait) {
                    clearInterval(interval);
                    console.error('FirebaseDB: Firestore not ready after 5s');
                }
                waited += step;
            }, step);
        }
    }

    // ===== Cache Management (unchanged from Appwrite version) =====

    initCacheCleanup() {
        this.cleanExpiredCache();
        setInterval(() => this.cleanExpiredCache(), 10 * 60 * 1000);
    }

    getFromCache(key) {
        if (!this.cacheConfig.enabled) return null;
        try {
            const cached = localStorage.getItem(key);
            if (!cached) return null;
            const data = JSON.parse(cached);
            if (data.expiry && data.expiry < Date.now()) {
                localStorage.removeItem(key);
                return null;
            }
            return data.value;
        } catch (e) {
            return null;
        }
    }

    getDataVersion() {
        try { return localStorage.getItem(this.cacheConfig.dataVersionKey) || '0'; }
        catch (e) { return '0'; }
    }

    bumpDataVersion() {
        const v = Date.now().toString();
        try { localStorage.setItem(this.cacheConfig.dataVersionKey, v); } catch (e) {}
        this.currentDataVersion = v;
    }

    syncCacheVersion() {
        const latest = this.getDataVersion();
        if (latest !== this.currentDataVersion) {
            this.clearProductsCache();
            this.currentDataVersion = latest;
        }
    }

    setCache(key, value, ttl = this.cacheConfig.defaultTTL) {
        if (!this.cacheConfig.enabled) return;
        try {
            localStorage.setItem(key, JSON.stringify({ value, expiry: Date.now() + ttl, timestamp: Date.now() }));
        } catch (e) {
            if (e.name === 'QuotaExceededError') this.clearOldCache();
        }
    }

    removeFromCache(key) {
        try { localStorage.removeItem(key); } catch (e) {}
    }

    clearProductsCache() {
        try {
            localStorage.removeItem(this.cacheConfig.productsKey);
            localStorage.removeItem(this.cacheConfig.categoryCountsKey);
            localStorage.removeItem(this.cacheConfig.lastFetchKey);
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && k.startsWith(this.cacheConfig.productPrefix)) {
                    localStorage.removeItem(k);
                }
            }
        } catch (e) {}
    }

    cleanExpiredCache() {
        try {
            const now = Date.now();
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('cached_') || k.startsWith(this.cacheConfig.productPrefix))) {
                    try {
                        const c = JSON.parse(localStorage.getItem(k));
                        if (c.expiry && c.expiry < now) localStorage.removeItem(k);
                    } catch (e) {
                        localStorage.removeItem(k);
                    }
                }
            }
        } catch (e) {}
    }

    clearOldCache() {
        try {
            const entries = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('cached_') || k.startsWith(this.cacheConfig.productPrefix))) {
                    try {
                        const c = JSON.parse(localStorage.getItem(k));
                        entries.push({ key: k, timestamp: c.timestamp || 0 });
                    } catch (e) { localStorage.removeItem(k); }
                }
            }
            entries.sort((a, b) => a.timestamp - b.timestamp);
            const toRemove = Math.ceil(entries.length / 2);
            for (let i = 0; i < toRemove; i++) localStorage.removeItem(entries[i].key);
        } catch (e) {}
    }

    getCacheStats() {
        try {
            let total = 0, expired = 0;
            const now = Date.now();
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('cached_') || k.startsWith(this.cacheConfig.productPrefix))) {
                    total++;
                    try {
                        const c = JSON.parse(localStorage.getItem(k));
                        if (c.expiry && c.expiry < now) expired++;
                    } catch (e) { expired++; }
                }
            }
            return { totalEntries: total, expiredEntries: expired, activeEntries: total - expired };
        } catch (e) {
            return { totalEntries: 0, expiredEntries: 0, activeEntries: 0 };
        }
    }

    // ===== Wait helper: ensures Firestore is initialized =====
    async _waitForDB() {
        if (this.db) return;
        return new Promise((resolve, reject) => {
            const maxWait = 5000;
            const step = 100;
            let waited = 0;
            const iv = setInterval(() => {
                if (window._firestore) {
                    this.db = window._firestore;
                    this.storage = window._storage;
                    clearInterval(iv);
                    resolve();
                } else if (waited >= maxWait) {
                    clearInterval(iv);
                    reject(new Error('Firestore not initialized'));
                }
                waited += step;
            }, step);
        });
    }

    // ===== Product Operations =====

    async getAllProducts(options = {}) {
        await this._waitForDB();
        const { category, featured, limit = 100, offset = 0, forceRefresh = false } = options;
        this.syncCacheVersion();

        const cacheKey = `${this.cacheConfig.productsKey}_${category || 'all'}_${featured || 'false'}_${limit}_${offset}`;
        if (!forceRefresh) {
            const cached = this.getFromCache(cacheKey);
            if (cached) { console.log('Returning cached products'); return cached; }
        }

        try {
            const { collection, query, where, orderBy, limit: fbLimit, getDocs } = window._firestoreAPI;
            const colRef = collection(this.db, this.productsCollectionId);

            const constraints = [];
            if (category && category !== 'all') constraints.push(where('category', '==', category));
            if (featured) constraints.push(where('featured', '==', true));
            constraints.push(orderBy('createdAt', 'desc'));
            constraints.push(fbLimit(limit));

            const q = query(colRef, ...constraints);
            const snapshot = await getDocs(q);
            const products = snapshot.docs.map(doc => this.formatDocument({ $id: doc.id, ...doc.data() }));

            this.setCache(cacheKey, products);
            this.setCache(this.cacheConfig.lastFetchKey, Date.now());
            return products;
        } catch (error) {
            console.error('Error fetching products:', error);
            const cached = this.getFromCache(cacheKey);
            if (cached) return cached;
            throw error;
        }
    }

    async getProductById(id, options = {}) {
        await this._waitForDB();
        const { forceRefresh = false } = options;
        const cacheKey = `${this.cacheConfig.productPrefix}${id}`;
        this.syncCacheVersion();

        if (!forceRefresh) {
            const cached = this.getFromCache(cacheKey);
            if (cached) { console.log('Returning cached product'); return cached; }
        }

        try {
            const { doc, getDoc } = window._firestoreAPI;
            const docRef = doc(this.db, this.productsCollectionId, id);
            const snapshot = await getDoc(docRef);
            if (!snapshot.exists()) return null;
            const product = this.formatDocument({ $id: snapshot.id, ...snapshot.data() });
            this.setCache(cacheKey, product);
            return product;
        } catch (error) {
            console.error('Error fetching product:', error);
            const cached = this.getFromCache(cacheKey);
            if (cached) return cached;
            throw error;
        }
    }

    async getProductsByCategory(category, options = {}) {
        return this.getAllProducts({ category, ...options });
    }

    async getFeaturedProducts(limit = 6, options = {}) {
        return this.getAllProducts({ featured: true, limit, ...options });
    }

    async searchProducts(query, options = {}) {
        try {
            const allProducts = await this.getAllProducts({ limit: 1000, ...options });
            const term = query.toLowerCase();
            return allProducts.filter(p =>
                (p.product_name && p.product_name.toLowerCase().includes(term)) ||
                (p.short_description && p.short_description.toLowerCase().includes(term)) ||
                (p.category && p.category.toLowerCase().includes(term)) ||
                (p.product_tags && p.product_tags.some(t => t.toLowerCase().includes(term)))
            );
        } catch (error) {
            console.error('Error searching products:', error);
            throw error;
        }
    }

    // ===== Admin Operations =====

    async addProduct(productData) {
        await this._waitForDB();
        try {
            const { collection, addDoc, serverTimestamp } = window._firestoreAPI;
            const colRef = collection(this.db, this.productsCollectionId);
            const data = this.formatDataForFirebase(productData);
            data.createdAt = serverTimestamp();
            data.updatedAt = serverTimestamp();

            const docRef = await addDoc(colRef, data);
            this.clearProductsCache();
            this.bumpDataVersion();
            return this.formatDocument({ $id: docRef.id, ...data });
        } catch (error) {
            console.error('Error adding product:', error);
            throw error;
        }
    }

    async updateProduct(id, productData) {
        await this._waitForDB();
        try {
            const { doc, updateDoc, serverTimestamp } = window._firestoreAPI;
            const docRef = doc(this.db, this.productsCollectionId, id);
            const data = this.formatDataForFirebase(productData);
            data.updatedAt = serverTimestamp();

            await updateDoc(docRef, data);

            // Re-fetch to get latest snapshot
            const { getDoc } = window._firestoreAPI;
            const snap = await getDoc(docRef);
            const product = this.formatDocument({ $id: snap.id, ...snap.data() });

            this.setCache(`${this.cacheConfig.productPrefix}${id}`, product);
            this.clearProductsCache();
            this.bumpDataVersion();
            return product;
        } catch (error) {
            console.error('Error updating product:', error);
            throw error;
        }
    }

    async deleteProduct(id) {
        await this._waitForDB();
        try {
            const { doc, deleteDoc } = window._firestoreAPI;
            await deleteDoc(doc(this.db, this.productsCollectionId, id));
            this.removeFromCache(`${this.cacheConfig.productPrefix}${id}`);
            this.clearProductsCache();
            this.bumpDataVersion();
            return true;
        } catch (error) {
            console.error('Error deleting product:', error);
            throw error;
        }
    }

    async updateStock(id, quantity) {
        return this.updateProduct(id, { stock_quantity: quantity });
    }

    // ===== Storage Operations =====

    extractFileIdFromUrl(fileUrl) {
        // Extract Firebase Storage path from download URL
        const match = String(fileUrl || '').match(/\/o\/(.+?)\?/);
        return match ? decodeURIComponent(match[1]) : null;
    }

    async deleteImageByUrl(fileUrl) {
        if (!fileUrl || !fileUrl.includes('firebasestorage')) return false;
        try {
            const { ref, deleteObject } = window._storageAPI;
            const storageRef = ref(this.storage, this.extractFileIdFromUrl(fileUrl));
            await deleteObject(storageRef);
            return true;
        } catch (error) {
            console.warn('Error deleting image:', error);
            return false;
        }
    }

    async deleteImagesByUrls(urls = []) {
        if (!Array.isArray(urls) || urls.length === 0) return;
        await Promise.all(urls.map(url => this.deleteImageByUrl(url)));
    }

    async uploadImage(file, folder = 'product-images') {
        await this._waitForDB();
        try {
            const { ref, uploadBytes, getDownloadURL } = window._storageAPI;
            const timestamp = Date.now();
            const random = Math.random().toString(36).substring(2, 10);
            const ext = file.name.split('.').pop().toLowerCase();
            const path = `${folder}/${timestamp}_${random}.${ext}`;

            const storageRef = ref(this.storage, path);
            const snapshot = await uploadBytes(storageRef, file);
            const url = await getDownloadURL(snapshot.ref);
            return url;
        } catch (error) {
            console.error('Error uploading image:', error);
            throw error;
        }
    }

    // ===== Statistics =====

    async getCategoryCounts(forceRefresh = false) {
        this.syncCacheVersion();
        if (!forceRefresh) {
            const cached = this.getFromCache(this.cacheConfig.categoryCountsKey);
            if (cached) return cached;
        }
        try {
            const products = await this.getAllProducts({ limit: 1000 });
            const counts = {};
            products.forEach(p => {
                if (p.category) counts[p.category] = (counts[p.category] || 0) + 1;
            });
            this.setCache(this.cacheConfig.categoryCountsKey, counts);
            return counts;
        } catch (error) {
            console.error('Error getting category counts:', error);
            const cached = this.getFromCache(this.cacheConfig.categoryCountsKey);
            if (cached) return cached;
            throw error;
        }
    }

    async getProductCount() {
        try {
            const products = await this.getAllProducts({ limit: 1000 });
            return products.length;
        } catch (error) {
            console.error('Error getting product count:', error);
            throw error;
        }
    }

    // ===== Data Formatting =====

    normalizeProductImageUrls(rawValue) {
        if (Array.isArray(rawValue)) return rawValue.filter(Boolean).slice(0, 5);
        if (typeof rawValue === 'string') {
            const t = rawValue.trim();
            if (!t) return [];
            if (t.startsWith('[')) {
                try {
                    const parsed = JSON.parse(t);
                    if (Array.isArray(parsed)) return parsed.filter(Boolean).slice(0, 5);
                } catch (e) {}
            }
            return [t].slice(0, 5);
        }
        return [];
    }

    formatDocument(doc) {
        if (!doc) return null;
        const productImageUrls = this.normalizeProductImageUrls(doc.product_image_urls);
        const primaryImage = productImageUrls[0] || doc.product_image_url || 'https://via.placeholder.com/300x300?text=No+Image';

        return {
            $id: doc.$id,
            id: doc.$id,
            product_name: doc.product_name || '',
            name: doc.product_name || '',
            short_description: doc.short_description || '',
            description: doc.short_description || '',
            main_price: doc.main_price || 0,
            price: doc.main_price || 0,
            original_price: doc.main_price || 0,
            discount_price: doc.discount_price || null,
            category: doc.category || 'uncategorized',
            category_name: doc.category || 'uncategorized',
            product_image_url: primaryImage,
            product_image_urls: productImageUrls.length > 0 ? productImageUrls : (doc.product_image_url ? [doc.product_image_url] : []),
            image: primaryImage,
            stock_quantity: doc.stock_quantity || 0,
            stock: doc.stock_quantity || 0,
            colour_options: doc.colour_options || [],
            colors: doc.colour_options || [],
            product_tags: doc.product_tags || [],
            tags: doc.product_tags || [],
            featured: doc.featured || false,
            badge: doc.badge || '',
            product_colour: doc.product_colour || '',
            box: doc.box || 'without box',
            box_price: doc.box_price || 0,
            created_date: doc.createdAt ? (doc.createdAt.toDate ? doc.createdAt.toDate().toISOString() : doc.createdAt) : '',
            updated_date: doc.updatedAt ? (doc.updatedAt.toDate ? doc.updatedAt.toDate().toISOString() : doc.updatedAt) : ''
        };
    }

    formatDocuments(docs) {
        if (!Array.isArray(docs)) return [];
        return docs.map(doc => this.formatDocument(doc)).filter(Boolean);
    }

    formatDataForFirebase(data) {
        const f = {};
        if (data.product_name !== undefined) f.product_name = data.product_name;
        if (data.category !== undefined) f.category = data.category;
        if (data.main_price !== undefined) f.main_price = Number(data.main_price);
        if (data.discount_price !== undefined) f.discount_price = data.discount_price !== null ? Number(data.discount_price) : null;
        if (data.stock_quantity !== undefined) f.stock_quantity = Number(data.stock_quantity);
        if (data.short_description !== undefined) f.short_description = data.short_description;
        if (data.product_image_url !== undefined) f.product_image_url = data.product_image_url;
        if (data.product_image_urls !== undefined) {
            f.product_image_urls = this.normalizeProductImageUrls(data.product_image_urls);
        }
        if (data.colour_options !== undefined) f.colour_options = data.colour_options;
        if (data.product_tags !== undefined) f.product_tags = data.product_tags;
        if (data.featured !== undefined) f.featured = Boolean(data.featured);
        if (data.badge !== undefined) f.badge = data.badge;
        if (data.product_colour !== undefined) f.product_colour = data.product_colour;
        if (data.box !== undefined) f.box = data.box;
        if (data.box_price !== undefined) f.box_price = Number(data.box_price);
        if (data.status !== undefined) f.status = data.status;
        return f;
    }
}

// Initialize Firebase instance (mirrors "const appwriteDB = new AppwriteDB()")
const appwriteDB = new FirebaseDB();

// Keep backward-compatible global alias
window.appwriteCache = {
    clear: () => appwriteDB.clearProductsCache(),
    stats: () => appwriteDB.getCacheStats(),
    clean: () => appwriteDB.cleanExpiredCache()
};
