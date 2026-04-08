<?php
require_once __DIR__ . '/config.php';
setCorsHeaders();

// Handle preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200); exit;
}

$method = $_SERVER['REQUEST_METHOD'];
$id     = $_GET['id'] ?? null;

switch ($method) {
    case 'GET':    handleGet($id);    break;
    case 'POST':   handlePost();      break;
    case 'PUT':    handlePut($id);    break;
    case 'DELETE': handleDelete($id); break;
    default: jsonResponse(['error' => 'Method not allowed'], 405);
}

// ─── GET ──────────────────────────────────────────────────────────────────────
function handleGet($id) {
    $db = getDB();

    if ($id) {
        // Single product
        $stmt = $db->prepare("SELECT * FROM products WHERE id = ? LIMIT 1");
        $stmt->bind_param('i', $id);
        $stmt->execute();
        $result = $stmt->get_result();
        $row = $result->fetch_assoc();
        if (!$row) { jsonResponse(['error' => 'Product not found'], 404); }
        jsonResponse(formatProduct($row));
    }

    // List products with filters
    $where  = [];
    $params = [];
    $types  = '';

    $category = $_GET['category'] ?? '';
    $featured = $_GET['featured'] ?? '';
    $limit    = min((int)($_GET['limit']  ?? 100), 1000);
    $offset   = max((int)($_GET['offset'] ?? 0), 0);
    $search   = $_GET['search'] ?? '';

    if ($category && $category !== 'all') {
        // Support 'watches' as umbrella (all *watches* categories)
        if ($category === 'watches') {
            $where[]  = "(category = 'watches' OR category = 'mens-watches' OR category = 'female-watches' OR category = 'unisex-watches')";
        } else {
            $where[]  = "category = ?";
            $params[] = $category;
            $types   .= 's';
        }
    }

    if ($featured === 'true' || $featured === '1') {
        $where[]  = "featured = 1";
    }

    if ($search) {
        $like     = '%' . $search . '%';
        $where[]  = "(product_name LIKE ? OR short_description LIKE ? OR category LIKE ?)";
        $params[] = $like; $params[] = $like; $params[] = $like;
        $types   .= 'sss';
    }

    $sql = "SELECT * FROM products";
    if ($where) { $sql .= " WHERE " . implode(' AND ', $where); }
    $sql .= " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    $params[] = $limit; $params[] = $offset;
    $types   .= 'ii';

    $stmt = $db->prepare($sql);
    if ($params) { $stmt->bind_param($types, ...$params); }
    $stmt->execute();
    $result = $stmt->get_result();

    $products = [];
    while ($row = $result->fetch_assoc()) {
        $products[] = formatProduct($row);
    }

    jsonResponse(['documents' => $products, 'total' => count($products)]);
}

// ─── POST (Add Product) ───────────────────────────────────────────────────────
function handlePost() {
    $data = json_decode(file_get_contents('php://input'), true) ?? [];
    if (!$data || empty($data['product_name'])) {
        jsonResponse(['error' => 'product_name is required'], 400);
    }

    $db = getDB();
    $p  = sanitizeProduct($data);

    $stmt = $db->prepare("
        INSERT INTO products
          (product_name, category, main_price, discount_price, stock_quantity,
           short_description, product_image_url, product_image_urls,
           colour_options, product_tags, featured, badge, product_colour,
           box, box_price)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ");

    $stmt->bind_param(
        'ssddiissssiissd',
        $p['product_name'], $p['category'],
        $p['main_price'],   $p['discount_price'], $p['stock_quantity'],
        $p['short_description'], $p['product_image_url'], $p['product_image_urls'],
        $p['colour_options'], $p['product_tags'], $p['featured'],
        $p['badge'], $p['product_colour'], $p['box'], $p['box_price']
    );

    if (!$stmt->execute()) {
        jsonResponse(['error' => 'Insert failed: ' . $stmt->error], 500);
    }

    $newId = $db->insert_id;
    $product = getProductById($db, $newId);
    jsonResponse(formatProduct($product), 201);
}

// ─── PUT (Update Product) ─────────────────────────────────────────────────────
function handlePut($id) {
    if (!$id) { jsonResponse(['error' => 'id is required for update'], 400); }

    $data = json_decode(file_get_contents('php://input'), true) ?? [];
    $db   = getDB();
    $p    = sanitizeProduct($data);

    $stmt = $db->prepare("
        UPDATE products SET
          product_name=?, category=?, main_price=?, discount_price=?,
          stock_quantity=?, short_description=?, product_image_url=?,
          product_image_urls=?, colour_options=?, product_tags=?,
          featured=?, badge=?, product_colour=?, box=?, box_price=?
        WHERE id=?
    ");

    $stmt->bind_param(
        'ssddiissssiissdi',
        $p['product_name'], $p['category'],
        $p['main_price'],   $p['discount_price'], $p['stock_quantity'],
        $p['short_description'], $p['product_image_url'], $p['product_image_urls'],
        $p['colour_options'], $p['product_tags'], $p['featured'],
        $p['badge'], $p['product_colour'], $p['box'], $p['box_price'],
        $id
    );

    if (!$stmt->execute()) {
        jsonResponse(['error' => 'Update failed: ' . $stmt->error], 500);
    }

    $product = getProductById($db, $id);
    if (!$product) { jsonResponse(['error' => 'Product not found after update'], 404); }
    jsonResponse(formatProduct($product));
}

// ─── DELETE ───────────────────────────────────────────────────────────────────
function handleDelete($id) {
    if (!$id) { jsonResponse(['error' => 'id is required for delete'], 400); }

    $db   = getDB();
    $stmt = $db->prepare("DELETE FROM products WHERE id = ?");
    $stmt->bind_param('i', $id);

    if (!$stmt->execute()) {
        jsonResponse(['error' => 'Delete failed: ' . $stmt->error], 500);
    }
    if ($stmt->affected_rows === 0) { jsonResponse(['error' => 'Product not found'], 404); }

    jsonResponse(['success' => true, 'message' => 'Product deleted']);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getProductById($db, $id) {
    $stmt = $db->prepare("SELECT * FROM products WHERE id = ? LIMIT 1");
    $stmt->bind_param('i', $id);
    $stmt->execute();
    return $stmt->get_result()->fetch_assoc();
}

function sanitizeProduct($data) {
    // Encode arrays as JSON strings for storage
    $encodeArray = function($val) {
        if (is_array($val))  return json_encode($val, JSON_UNESCAPED_UNICODE);
        if (is_string($val)) return $val; // already encoded or plain string
        return '[]';
    };

    return [
        'product_name'      => trim($data['product_name']   ?? ''),
        'category'          => trim($data['category']        ?? ''),
        'main_price'        => (float)($data['main_price']   ?? 0),
        'discount_price'    => isset($data['discount_price']) && $data['discount_price'] !== null && $data['discount_price'] !== ''
                                 ? (float)$data['discount_price'] : null,
        'stock_quantity'    => (int)($data['stock_quantity'] ?? 0),
        'short_description' => trim($data['short_description'] ?? ''),
        'product_image_url' => trim($data['product_image_url'] ?? ''),
        'product_image_urls'=> $encodeArray($data['product_image_urls'] ?? '[]'),
        'colour_options'    => $encodeArray($data['colour_options']     ?? '[]'),
        'product_tags'      => $encodeArray($data['product_tags']       ?? '[]'),
        'featured'          => empty($data['featured']) ? 0 : 1,
        'badge'             => trim($data['badge']             ?? ''),
        'product_colour'    => trim($data['product_colour']   ?? ''),
        'box'               => trim($data['box']               ?? 'without box'),
        'box_price'         => (float)($data['box_price']     ?? 0),
    ];
}

function formatProduct($row) {
    if (!$row) return null;

    $decodeJson = function($val) {
        if (is_array($val)) return $val;
        $trimmed = trim((string)$val);
        if ($trimmed === '' || $trimmed === 'null') return [];
        if ($trimmed[0] === '[' || $trimmed[0] === '{') {
            $decoded = json_decode($trimmed, true);
            return is_array($decoded) ? $decoded : [];
        }
        return $trimmed ? [$trimmed] : [];
    };

    $imageUrls   = $decodeJson($row['product_image_urls']);
    $primaryImg  = $imageUrls[0] ?? ($row['product_image_url'] ?? '');

    // Ensure primary is also in the urls list
    if ($primaryImg && empty($imageUrls)) {
        $imageUrls = [$primaryImg];
    }

    return [
        '$id'               => (string)$row['id'],
        'id'                => (string)$row['id'],
        'product_name'      => $row['product_name']      ?? '',
        'name'              => $row['product_name']      ?? '',
        'short_description' => $row['short_description'] ?? '',
        'description'       => $row['short_description'] ?? '',
        'main_price'        => (float)($row['main_price']     ?? 0),
        'price'             => (float)($row['main_price']     ?? 0),
        'original_price'    => (float)($row['main_price']     ?? 0),
        'discount_price'    => $row['discount_price'] !== null ? (float)$row['discount_price'] : null,
        'category'          => $row['category']         ?? 'uncategorized',
        'category_name'     => $row['category']         ?? 'uncategorized',
        'product_image_url' => $primaryImg,
        'product_image_urls'=> $imageUrls,
        'image'             => $primaryImg,
        'stock_quantity'    => (int)($row['stock_quantity'] ?? 0),
        'stock'             => (int)($row['stock_quantity'] ?? 0),
        'colour_options'    => $decodeJson($row['colour_options']),
        'colors'            => $decodeJson($row['colour_options']),
        'product_tags'      => $decodeJson($row['product_tags']),
        'tags'              => $decodeJson($row['product_tags']),
        'featured'          => (bool)($row['featured']    ?? false),
        'badge'             => $row['badge']              ?? '',
        'product_colour'    => $row['product_colour']     ?? '',
        'box'               => $row['box']                ?? 'without box',
        'box_price'         => (float)($row['box_price'] ?? 0),
        'created_date'      => $row['created_at']         ?? '',
        'updated_date'      => $row['updated_at']         ?? '',
        '$createdAt'        => $row['created_at']         ?? '',
        '$updatedAt'        => $row['updated_at']         ?? '',
    ];
}
