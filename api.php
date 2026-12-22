<?php
/**
 * ТВОЙ ГАРДЕРОБ (Муром) — Zero-DB Server Backend (api.php)
 * Работает на любом PHP-хостинге (Timeweb / Beget / Reg.ru).
 * Хранит каталог товаров, загруженные фото (uploads/) и заказы (data/).
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

$MANAGER_PIN = '1234';

$DATA_DIR = __DIR__ . '/data';
$UPLOAD_DIR = __DIR__ . '/uploads';
$CATALOG_FILE = $DATA_DIR . '/catalog.json';
$ORDERS_FILE = $DATA_DIR . '/orders.json';

if (!is_dir($DATA_DIR)) {
    @mkdir($DATA_DIR, 0755, true);
    @file_put_contents($DATA_DIR . '/.htaccess', "Deny from all\n");
}
if (!is_dir($UPLOAD_DIR)) {
    @mkdir($UPLOAD_DIR, 0755, true);
}

function respond($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json($file, $default) {
    if (!file_exists($file)) return $default;
    $raw = @file_get_contents($file);
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : $default;
}

function write_json($file, $data) {
    $fp = @fopen($file, 'c+');
    if (!$fp) return false;
    if (flock($fp, LOCK_EX)) {
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        fflush($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);
    return true;
}

function require_pin($expectedPin) {
    $pin = '';
    if (isset($_SERVER['HTTP_X_MANAGER_PIN'])) {
        $pin = trim($_SERVER['HTTP_X_MANAGER_PIN']);
    } elseif (isset($_GET['pin'])) {
        $pin = trim($_GET['pin']);
    }
    if ($pin !== $expectedPin) {
        respond(['ok' => false, 'error' => 'Неверный PIN-код'], 401);
    }
}

$action = isset($_GET['action']) ? $_GET['action'] : 'ping';
$method = $_SERVER['REQUEST_METHOD'];

// 1. Health check
if ($action === 'ping') {
    respond(['ok' => true, 'server' => true]);
}

// 2. Public: Get live catalog
if ($action === 'get_catalog' && $method === 'GET') {
    if (!file_exists($CATALOG_FILE)) {
        respond(['ok' => true, 'products' => null]);
    }
    $products = read_json($CATALOG_FILE, null);
    respond(['ok' => true, 'products' => $products]);
}

// 3. Manager: Save catalog
if ($action === 'save_catalog' && $method === 'POST') {
    require_pin($MANAGER_PIN);
    $body = json_decode(file_get_contents('php://input'), true);
    $items = isset($body['products']) && is_array($body['products']) ? $body['products'] : (is_array($body) ? $body : null);
    if (!is_array($items)) {
        respond(['ok' => false, 'error' => 'Неверный формат каталога'], 400);
    }
    if (!write_json($CATALOG_FILE, array_values($items))) {
        respond(['ok' => false, 'error' => 'Не удалось сохранить файл каталога'], 500);
    }
    respond(['ok' => true, 'count' => count($items)]);
}

// 4. Manager: Upload product image (base64 dataUrl)
if ($action === 'upload_image' && $method === 'POST') {
    require_pin($MANAGER_PIN);
    $body = json_decode(file_get_contents('php://input'), true);
    $dataUrl = isset($body['dataUrl']) ? (string)$body['dataUrl'] : '';
    if (!preg_match('/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i', $dataUrl, $m)) {
        respond(['ok' => false, 'error' => 'Поддерживаются только JPG, PNG и WebP'], 400);
    }
    $ext = strtolower($m[1]) === 'jpeg' ? 'jpg' : strtolower($m[1]);
    $bin = base64_decode($m[2]);
    if ($bin === false || strlen($bin) > 6 * 1024 * 1024) {
        respond(['ok' => false, 'error' => 'Файл повреждён или превышает 6 МБ'], 400);
    }
    $filename = 'item-' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.' . $ext;
    $target = $UPLOAD_DIR . '/' . $filename;
    if (@file_put_contents($target, $bin) === false) {
        respond(['ok' => false, 'error' => 'Не удалось сохранить изображение'], 500);
    }
    respond(['ok' => true, 'url' => './uploads/' . $filename]);
}

// 5. Public: Create order
if ($action === 'create_order' && $method === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    if (!is_array($body) || empty($body['items'])) {
        respond(['ok' => false, 'error' => 'Пустой заказ'], 400);
    }
    $order = [
        'id' => isset($body['id']) ? preg_replace('/[^#0-9A-Za-z-]/', '', (string)$body['id']) : '#' . rand(1000, 9999),
        'createdAt' => gmdate('c'),
        'status' => 'new',
        'name' => mb_substr(trim((string)($body['name'] ?? '')), 0, 100),
        'phone' => mb_substr(trim((string)($body['phone'] ?? '')), 0, 80),
        'delivery' => mb_substr(trim((string)($body['delivery'] ?? '')), 0, 100),
        'comment' => mb_substr(trim((string)($body['comment'] ?? '')), 0, 300),
        'items' => array_slice($body['items'], 0, 50),
        'total' => (float)($body['total'] ?? 0)
    ];
    $orders = read_json($ORDERS_FILE, []);
    array_unshift($orders, $order);
    $orders = array_slice($orders, 0, 500);
    write_json($ORDERS_FILE, $orders);
    respond(['ok' => true, 'order' => $order]);
}

// 6. Manager: Get orders
if ($action === 'get_orders' && $method === 'GET') {
    require_pin($MANAGER_PIN);
    respond(['ok' => true, 'orders' => read_json($ORDERS_FILE, [])]);
}

// 7. Manager: Update orders
if ($action === 'update_orders' && $method === 'POST') {
    require_pin($MANAGER_PIN);
    $body = json_decode(file_get_contents('php://input'), true);
    $orders = isset($body['orders']) && is_array($body['orders']) ? $body['orders'] : (is_array($body) ? $body : null);
    if (!is_array($orders)) {
        respond(['ok' => false, 'error' => 'Неверный формат заказов'], 400);
    }
    write_json($ORDERS_FILE, array_values($orders));
    respond(['ok' => true]);
}

respond(['ok' => false, 'error' => 'Неизвестное действие'], 400);
