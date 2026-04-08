// Storeify Watches - Configuration File
// Edit these settings to customize your store

const CONFIG = {
    // Store Information
    storeName: 'Storeify Watches',
    storeTagline: 'Premium Lifestyle Accessories',
    storeDescription: 'Discover our curated collection of premium watches, sunglasses, and couple watches.',
    
    // WhatsApp Configuration
    whatsapp: {
        number: '919689467611', // Format: country code + number (no + or spaces)
        message: 'Hello! I want to order from Storeify Watches.',
        enabled: true
    },
    
    // ── Firebase Configuration ────────────────────────────────────────────
    // Step 1: Create a project at https://console.firebase.google.com
    // Step 2: Register a Web App inside the project
    // Step 3: Copy the firebaseConfig values shown and paste them below
    firebase: {
        apiKey:            'PASTE_YOUR_FIREBASE_API_KEY_HERE',
        authDomain:        'YOUR_PROJECT_ID.firebaseapp.com',
        projectId:         'YOUR_PROJECT_ID',
        storageBucket:     'YOUR_PROJECT_ID.firebasestorage.app',
        messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
        appId:             'YOUR_APP_ID',
        productsCollectionId: 'products'   // Firestore collection name
    },
    
    // Cache Configuration
    cache: {
        enabled: true,
        defaultTTL: 5 * 60 * 1000, // 5 minutes in milliseconds
        cleanupInterval: 10 * 60 * 1000 // 10 minutes
    },
    
    // Admin Configuration
    admin: {
        // Simple password protection (in production, use proper authentication)
        password: 'admin123',
        sessionDuration: 3600000 // 1 hour in milliseconds
    },
    
    // Currency Configuration
    currency: {
        symbol: '₹',
        code: 'INR',
        position: 'before' // 'before' or 'after'
    },
    
    // Categories
    categories: [
        { id: 'all', name: 'All Products', icon: 'grid' },
        { id: 'watches', name: 'All Watches', icon: 'watch' },
        { id: 'mens-watches', name: "Men's Watches", icon: 'watch' },
        { id: 'female-watches', name: 'Female Watches', icon: 'watch' },
        { id: 'unisex-watches', name: 'Unisex Watches', icon: 'watch' },
        { id: 'sunglasses', name: 'Sunglasses', icon: 'sun' },
        { id: 'couple-accessories', name: 'Couple Watches', icon: 'heart' }
    ],
    
    // Theme Colors
    colors: {
        primary: '#1a1a2e',
        secondary: '#16213e',
        accent: '#e94560',
        gold: '#d4af37',
        silver: '#c0c0c0',
        text: '#333333',
        lightText: '#666666',
        background: '#f8f9fa',
        white: '#ffffff'
    },
    
    // Social Links
    social: {
        instagram: 'https://www.instagram.com/storeify.watches?igsh=MTJ6bXgzNzRwdGdkag==',
        facebook: 'https://www.facebook.com/share/1EU6x2EHDr/?mibextid=wwXIfr',
        twitter: 'https://twitter.com/storeifywatches',
        whatsapp: 'https://wa.me/919876543210'
    },
    
    // Contact Information
    contact: {
        email: 'support@storeifywatches.com',
        phone: '+91 9689467611',
        address: '123 Fashion Street, Mumbai, India'
    }
};

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
}
