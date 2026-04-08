// ============================================================
// Storeify Watches - MySQL/PHP Backend Module
// Drop-in replacement for AppwriteDB / Firebase classes.
// All pages that previously loaded firebase.js or appwrite.js
// should now load this file instead.
// ============================================================

class AppwriteDB {
    constructor() {
        // Resolve project base path from the loaded script URL so this works
        // both when deployed at domain root and inside a sub-folder.
        const scriptSrc = document.currentScript?.src
            || [...document.getElementsByTagName('script')]
                .map((script) => script.src)
                .find((src) => src.includes('/js/db.js'))
            || '';
        const basePath = scriptSrc
            ? new URL('../', scriptSrc).pathname.replace(/\/$/, '')
            : '';

        // PHP API endpoints (absolute-to-project paths — work from any page depth)
        this.apiBase   = `${basePath}/api/products.php`;
        this.uploadUrl = `${basePath}/api/upload.php`;

        // ── Cache configuration ─────────────────────────────────────
        this.cacheConfig = {
            enabled:          true,
            defaultTTL:       5 * 60 * 1000,   // 5 minutes
            productsKey:      'cached_products',
            productPrefix:    'cached_product_',
            categoryCountsKey:'cached_category_counts',
            lastFetchKey:     'last_fetch_time',
            dataVersionKey:   'products_data_version'
        };

        this.currentDataVersion = this.getDataVersion();
        this.initCacheCleanup();
    }

    // ═══════════════════════════════════════════════════════════════
    // Cache Management (identical to original AppwriteDB)
    // ═══════════════════════════════════════════════════════════════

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
        } catch { return null; }
    }

    setCache(key, value, ttl = this.cacheConfig.defaultTTL) {
        if (!this.cacheConfig.enabled) return;
        try {
            localStorage.setItem(key, JSON.stringify({
                value,
                expiry:    Date.now() + ttl,
                timestamp: Date.now()
            }));
        } catch (e) {
            if (e.name === 'QuotaExceededError') this.clearOldCache();
        }
    }

    removeFromCache(key) {
        try { localStorage.removeItem(key); } catch {}
    }

    clearProductsCache() {
        try {
            localStorage.removeItem(this.cacheConfig.productsKey);
            localStorage.removeItem(this.cacheConfig.categoryCountsKey);
            localStorage.removeItem(this.cacheConfig.lastFetchKey);
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && k.startsWith(this.cacheConfig.productPrefix)) localStorage.removeItem(k);
            }
        } catch {}
    }

    cleanExpiredCache() {
        try {
            const now = Date.now();
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('cached_') || k.startsWith(this.cacheConfig.productPrefix))) {
                    try {
                        const d = JSON.parse(localStorage.getItem(k));
                        if (d.expiry && d.expiry < now) localStorage.removeItem(k);
                    } catch { localStorage.removeItem(k); }
                }
            }
        } catch {}
    }

    clearOldCache() {
        try {
            const entries = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('cached_') || k.startsWith(this.cacheConfig.productPrefix))) {
                    try {
                        const d = JSON.parse(localStorage.getItem(k));
                        entries.push({ key: k, timestamp: d.timestamp || 0 });
                    } catch { localStorage.removeItem(k); }
                }
            }
            entries.sort((a, b) => a.timestamp - b.timestamp);
            entries.slice(0, Math.ceil(entries.length / 2)).forEach(e => localStorage.removeItem(e.key));
        } catch {}
    }

    getDataVersion() {
        try { return localStorage.getItem(this.cacheConfig.dataVersionKey) || '0'; } catch { return '0'; }
    }

    bumpDataVersion() {
        const v = Date.now().toString();
        try { localStorage.setItem(this.cacheConfig.dataVersionKey, v); } catch {}
        this.currentDataVersion = v;
    }

    syncCacheVersion() {
        const latest = this.getDataVersion();
        if (latest !== this.currentDataVersion) {
            this.clearProductsCache();
            this.currentDataVersion = latest;
        }
    }

    getCacheStats() {
        try {
            let total = 0, expired = 0;
            const now = Date.now();
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('cached_') || k.startsWith(this.cacheConfig.productPrefix))) {
                    total++;
                    try { const d = JSON.parse(localStorage.getItem(k)); if (d.expiry && d.expiry < now) expired++; }
                    catch { expired++; }
                }
            }
            return { totalEntries: total, expiredEntries: expired, activeEntries: total - expired };
        } catch { return { totalEntries: 0, expiredEntries: 0, activeEntries: 0 }; }
    }

    // ═══════════════════════════════════════════════════════════════
    // API Helpers
    // ═══════════════════════════════════════════════════════════════

    async _fetch(url, options = {}) {
        const res = await fetch(url, {
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
            ...options
        });
        const text = await res.text();
        let data;
        try { data = JSON.parse(text); } catch { data = { error: text }; }
        if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`);
        return data;
    }

    // ═══════════════════════════════════════════════════════════════
    // Product Operations  (same interface as original AppwriteDB)
    // ═══════════════════════════════════════════════════════════════

    async getAllProducts(options = {}) {
        const { category, featured, limit = 100, offset = 0, forceRefresh = false } = options;

        this.syncCacheVersion();

        const cacheKey = `${this.cacheConfig.productsKey}_${category || 'all'}_${featured || 'false'}_${limit}_${offset}`;

        if (!forceRefresh) {
            const cached = this.getFromCache(cacheKey);
            if (cached) { console.log('Returning cached products'); return cached; }
        }

        try {
            const params = new URLSearchParams();
            if (category && category !== 'all') params.set('category', category);
            if (featured)                        params.set('featured', 'true');
            params.set('limit',  limit);
            params.set('offset', offset);

            const data     = await this._fetch(`${this.apiBase}?${params}`);
            const products = (data.documents || []).map(p => this.formatDocument(p));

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
        const { forceRefresh = false } = options;
        const cacheKey = `${this.cacheConfig.productPrefix}${id}`;

        this.syncCacheVersion();

        if (!forceRefresh) {
            const cached = this.getFromCache(cacheKey);
            if (cached) { console.log('Returning cached product'); return cached; }
        }

        try {
            const data    = await this._fetch(`${this.apiBase}?id=${encodeURIComponent(id)}`);
            const product = this.formatDocument(data);
            this.setCache(cacheKey, product);
            return product;
        } catch (error) {
            console.error('Error fetching product:', error);
            const cached = this.getFromCache(cacheKey);
            if (cached) return cached;
            if (error.message && error.message.includes('not found')) return null;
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
            const params = new URLSearchParams({ search: query, limit: 500 });
            const data   = await this._fetch(`${this.apiBase}?${params}`);
            return (data.documents || []).map(p => this.formatDocument(p));
        } catch (error) {
            console.error('Error searching products:', error);
            // fallback: local filter from cache
            try {
                const all  = await this.getAllProducts({ limit: 1000, ...options });
                const term = query.toLowerCase();
                return all.filter(p =>
                    (p.product_name       && p.product_name.toLowerCase().includes(term)) ||
                    (p.short_description  && p.short_description.toLowerCase().includes(term)) ||
                    (p.category           && p.category.toLowerCase().includes(term))
                );
            } catch { throw error; }
        }
    }

    // ── Admin write operations ──────────────────────────────────────

    async addProduct(productData) {
        try {
            const product = await this._fetch(this.apiBase, {
                method: 'POST',
                body:   JSON.stringify(this.formatDataForApi(productData))
            });
            this.clearProductsCache();
            this.bumpDataVersion();
            return this.formatDocument(product);
        } catch (error) {
            console.error('Error adding product:', error);
            throw error;
        }
    }

    async updateProduct(id, productData) {
        try {
            const product = await this._fetch(`${this.apiBase}?id=${encodeURIComponent(id)}`, {
                method: 'PUT',
                body:   JSON.stringify(this.formatDataForApi(productData))
            });
            const formatted = this.formatDocument(product);
            this.setCache(`${this.cacheConfig.productPrefix}${id}`, formatted);
            this.clearProductsCache();
            this.bumpDataVersion();
            return formatted;
        } catch (error) {
            console.error('Error updating product:', error);
            throw error;
        }
    }

    async deleteProduct(id) {
        try {
            await this._fetch(`${this.apiBase}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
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

    // ── Image upload ────────────────────────────────────────────────

    async uploadImage(file) {
        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch(this.uploadUrl, { method: 'POST', body: formData });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || `Upload failed: ${res.status}`);
            if (!data.url) throw new Error('No URL returned from upload');

            return data.url;  // e.g. '/uploads/product_123abc.jpg'
        } catch (error) {
            console.error('Error uploading image:', error);
            throw error;
        }
    }

    // Stub: image deletion (for compatibility — on MySQL we just remove the URL)
    async deleteImageByUrl()   { return true; }
    async deleteImagesByUrls() { return; }
    extractFileIdFromUrl()     { return null; }

    // ── Statistics ──────────────────────────────────────────────────

    async getCategoryCounts(forceRefresh = false) {
        this.syncCacheVersion();

        if (!forceRefresh) {
            const cached = this.getFromCache(this.cacheConfig.categoryCountsKey);
            if (cached) return cached;
        }

        try {
            const products = await this.getAllProducts({ limit: 1000 });
            const counts   = {};
            products.forEach(p => {
                if (p.category) counts[p.category] = (counts[p.category] || 0) + 1;
            });
            this.setCache(this.cacheConfig.categoryCountsKey, counts);
            return counts;
        } catch (error) {
            const cached = this.getFromCache(this.cacheConfig.categoryCountsKey);
            if (cached) return cached;
            throw error;
        }
    }

    async getProductCount() {
        const products = await this.getAllProducts({ limit: 1000 });
        return products.length;
    }

    // ═══════════════════════════════════════════════════════════════
    // Data Formatting  (identical output shape to original)
    // ═══════════════════════════════════════════════════════════════

    normalizeProductImageUrls(rawValue) {
        if (Array.isArray(rawValue))     return rawValue.filter(Boolean).slice(0, 5);
        if (typeof rawValue === 'string') {
            const t = rawValue.trim();
            if (!t) return [];
            if (t.startsWith('[')) {
                try {
                    const p = JSON.parse(t);
                    if (Array.isArray(p)) return p.filter(Boolean).slice(0, 5);
                } catch {}
            }
            return [t].slice(0, 5);
        }
        return [];
    }

    formatDocument(doc) {
        if (!doc) return null;

        const imageUrls  = this.normalizeProductImageUrls(doc.product_image_urls);
        const primaryImg = imageUrls[0] || doc.product_image_url || '';

        const decodeArr = (val) => {
            if (Array.isArray(val)) return val;
            if (typeof val === 'string' && val.trim().startsWith('[')) {
                try { return JSON.parse(val); } catch {}
            }
            return [];
        };

        return {
            $id:               String(doc.id || doc.$id || ''),
            id:                String(doc.id || doc.$id || ''),
            product_name:      doc.product_name      || '',
            name:              doc.product_name      || '',
            short_description: doc.short_description || '',
            description:       doc.short_description || '',
            main_price:        parseFloat(doc.main_price  || 0),
            price:             parseFloat(doc.main_price  || 0),
            original_price:    parseFloat(doc.main_price  || 0),
            discount_price:    doc.discount_price !== null && doc.discount_price !== undefined
                                 ? parseFloat(doc.discount_price) : null,
            category:          doc.category      || 'uncategorized',
            category_name:     doc.category      || 'uncategorized',
            product_image_url: primaryImg,
            product_image_urls: imageUrls.length > 0 ? imageUrls : (primaryImg ? [primaryImg] : []),
            image:             primaryImg,
            stock_quantity:    parseInt(doc.stock_quantity || 0),
            stock:             parseInt(doc.stock_quantity || 0),
            colour_options:    decodeArr(doc.colour_options),
            colors:            decodeArr(doc.colour_options),
            product_tags:      decodeArr(doc.product_tags),
            tags:              decodeArr(doc.product_tags),
            featured:          Boolean(doc.featured),
            badge:             doc.badge          || '',
            product_colour:    doc.product_colour || '',
            box:               doc.box            || 'without box',
            box_price:         parseFloat(doc.box_price || 0),
            created_date:      doc.created_date   || doc.$createdAt || '',
            updated_date:      doc.updated_date   || doc.$updatedAt || '',
        };
    }

    formatDocuments(docs) {
        if (!Array.isArray(docs)) return [];
        return docs.map(d => this.formatDocument(d)).filter(Boolean);
    }

    // Prepare data for the PHP API (ensure arrays are proper JS arrays)
    formatDataForApi(data) {
        const out = { ...data };

        if (out.product_image_urls !== undefined) {
            out.product_image_urls = this.normalizeProductImageUrls(out.product_image_urls);
        }
        if (out.colour_options !== undefined && typeof out.colour_options === 'string') {
            try { out.colour_options = JSON.parse(out.colour_options); } catch { out.colour_options = []; }
        }
        if (out.product_tags !== undefined && typeof out.product_tags === 'string') {
            try { out.product_tags = JSON.parse(out.product_tags); } catch { out.product_tags = []; }
        }
        return out;
    }
}

// ── Global singleton (same name as before — no code changes needed elsewhere)
const appwriteDB = new AppwriteDB();
