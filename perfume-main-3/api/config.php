<?php
// ─── Hostinger MySQL Configuration ──────────────────────────────────────────
define('DB_HOST', 'localhost');
define('DB_NAME', 'u735789004_perfume');
define('DB_USER', 'u735789004_perfume');
define('DB_PASS', 'Zara@999');

// ─── CORS Headers (allow same domain + local dev) ────────────────────────────
function setCorsHeaders() {
    $allowedOrigins = ['https://storeifywatches.com', 'http://localhost', 'http://127.0.0.1'];
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (in_array($origin, $allowedOrigins) || empty($origin)) {
        header('Access-Control-Allow-Origin: ' . ($origin ?: '*'));
    }
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Content-Type: application/json; charset=utf-8');
}

// ─── Get DB Connection ────────────────────────────────────────────────────────
function getDB() {
    $conn = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME);
    if ($conn->connect_error) {
        http_response_code(500);
        echo json_encode(['error' => 'DB connection failed: ' . $conn->connect_error]);
        exit;
    }
    $conn->set_charset('utf8mb4');
    return $conn;
}

// ─── JSON Response Helper ─────────────────────────────────────────────────────
function jsonResponse($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
