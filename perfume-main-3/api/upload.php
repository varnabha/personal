<?php
require_once __DIR__ . '/config.php';
setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST')    { jsonResponse(['error' => 'POST required'], 405); }

// ─── Config ───────────────────────────────────────────────────────────────────
$allowedTypes = ['image/jpeg','image/jpg','image/png','image/webp','image/gif'];
$maxSize      = 5 * 1024 * 1024; // 5 MB
$uploadDir    = dirname(__DIR__) . '/uploads/';
$publicPath   = '/uploads/';

// Create upload directory if it doesn't exist
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0755, true);
}

// ─── Validate file ────────────────────────────────────────────────────────────
if (empty($_FILES['file'])) {
    jsonResponse(['error' => 'No file received. Use field name "file".'], 400);
}

$file = $_FILES['file'];

if ($file['error'] !== UPLOAD_ERR_OK) {
    $errors = [
        UPLOAD_ERR_INI_SIZE   => 'File too large (server limit)',
        UPLOAD_ERR_FORM_SIZE  => 'File too large (form limit)',
        UPLOAD_ERR_PARTIAL    => 'Upload incomplete',
        UPLOAD_ERR_NO_FILE    => 'No file uploaded',
        UPLOAD_ERR_NO_TMP_DIR => 'No temp directory',
        UPLOAD_ERR_CANT_WRITE => 'Cannot write file',
        UPLOAD_ERR_EXTENSION  => 'Upload blocked by extension',
    ];
    jsonResponse(['error' => $errors[$file['error']] ?? 'Upload error'], 400);
}

if ($file['size'] > $maxSize) {
    jsonResponse(['error' => 'File exceeds 5 MB limit'], 400);
}

// Check MIME type (use finfo for security)
$finfo    = new finfo(FILEINFO_MIME_TYPE);
$mimeType = $finfo->file($file['tmp_name']);

if (!in_array($mimeType, $allowedTypes)) {
    jsonResponse(['error' => 'Invalid file type: ' . $mimeType], 400);
}

// ─── Generate unique filename ─────────────────────────────────────────────────
$ext      = match($mimeType) {
    'image/jpeg', 'image/jpg' => 'jpg',
    'image/png'               => 'png',
    'image/webp'              => 'webp',
    'image/gif'               => 'gif',
    default                   => 'jpg',
};

$filename = 'product_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
$destPath = $uploadDir . $filename;

// ─── Move file ────────────────────────────────────────────────────────────────
if (!move_uploaded_file($file['tmp_name'], $destPath)) {
    jsonResponse(['error' => 'Failed to save file'], 500);
}

// Ensure the file is publicly readable
chmod($destPath, 0644);

$publicUrl = $publicPath . $filename;

jsonResponse([
    'success'    => true,
    'url'        => $publicUrl,
    'filename'   => $filename,
    'size'       => $file['size'],
    'mime'       => $mimeType,
]);
