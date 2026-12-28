<?php
// Partitions publiées pour la chorale. Pas de base de données : un dossier par partition.
//   <data>/<id>/score.json et <data>/<id>/<n>.png
// Lecture (en-tête X-Code : code chorale ou clé de publication) :
//   GET ?a=list   GET ?a=score&id=   GET ?a=page&id=&n=
// Publication (en-tête X-Key : clé de publication) :
//   POST ?a=page&id=&n=  (corps : PNG)    POST ?a=commit&id= (corps : JSON)    POST ?a=remove&id=
// Les pages vont dans <id>.new ; commit les bascule d'un coup : jamais de partition à moitié publiée.

header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');

function fail(int $status, string $msg): never {
  http_response_code($status);
  echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
  exit;
}

$config = @include __DIR__ . '/config.php';
if (!is_array($config)) fail(500, 'config.php manquant : copiez config.example.php en config.php.');
foreach (['data', 'code', 'key'] as $k) if (empty($config[$k])) fail(500, "config.php : « $k » manquant.");
if (strlen($config['code']) < 16 || strlen($config['key']) < 32) fail(500, 'config.php : code ou clé trop courts.');

$data = rtrim($config['data'], '/');
if (!is_dir($data) && !@mkdir($data, 0700, true)) fail(500, 'Dossier des données introuvable.');
// au cas où le dossier serait sous la racine web
if (!is_file("$data/.htaccess")) @file_put_contents("$data/.htaccess", "Require all denied\nDeny from all\n");

$code = $_SERVER['HTTP_X_CODE'] ?? '';
$key = $_SERVER['HTTP_X_KEY'] ?? '';
$publisher = $key !== '' && hash_equals($config['key'], $key);
$reader = $publisher || ($code !== '' && (hash_equals($config['code'], $code) || hash_equals($config['key'], $code)));

$a = $_GET['a'] ?? '';
$id = $_GET['id'] ?? '';
$post = $_SERVER['REQUEST_METHOD'] === 'POST';

if ($a !== 'list' && !preg_match('/^[A-Za-z0-9-]{8,64}$/', $id)) fail(400, 'Identifiant invalide.');
$dir = "$data/$id";
$page = function () {
  $n = $_GET['n'] ?? '';
  if (!preg_match('/^\d{1,3}$/', $n) || (int)$n >= 200) fail(400, 'Numéro de page invalide.');
  return (int)$n;
};

function rmtree(string $d): void {
  if (!is_dir($d)) return;
  foreach (scandir($d) as $f) if ($f !== '.' && $f !== '..') unlink("$d/$f");
  rmdir($d);
}

if (!$post) {
  if (!$reader) fail(401, 'Code chorale invalide.');
  if ($a === 'list') {
    $out = [];
    foreach (glob("$data/*/score.json") as $f) {
      if (str_ends_with(dirname($f), '.new') || str_ends_with(dirname($f), '.old')) continue;
      $s = json_decode(file_get_contents($f), true);
      $out[] = ['id' => $s['id'], 'title' => $s['title'], 'pageCount' => $s['pageCount'], 'voices' => array_keys($s['parts'] ?? []), 'publishedAt' => $s['publishedAt']];
    }
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
  } elseif ($a === 'score') {
    if (!is_file("$dir/score.json")) fail(404, 'Partition introuvable.');
    readfile("$dir/score.json");
  } elseif ($a === 'page') {
    $f = "$dir/" . $page() . '.png';
    if (!is_file($f)) fail(404, 'Page introuvable.');
    header('Content-Type: image/png');
    header('Cache-Control: private, max-age=86400');
    readfile($f);
  } else fail(400, 'Action inconnue.');
  exit;
}

if (!$publisher) fail(401, 'Clé de publication invalide.');
$body = file_get_contents('php://input');

if ($a === 'page') {
  $n = $page();
  if (strlen($body) > 15_000_000) fail(413, 'Page trop lourde.');
  $info = @getimagesizefromstring($body);
  if (!str_starts_with($body, "\x89PNG\r\n\x1a\n") || !$info || $info[2] !== IMAGETYPE_PNG) fail(400, 'Ce n\'est pas une image PNG.');
  if ($n === 0) rmtree("$dir.new"); // nouvelle publication : on repart d'un dossier vide
  if (!is_dir("$dir.new")) mkdir("$dir.new", 0700);
  file_put_contents("$dir.new/$n.png", $body);
  echo '{"ok":true}';
} elseif ($a === 'commit') {
  if (strlen($body) > 2_000_000) fail(413, 'Données trop lourdes.');
  $s = json_decode($body, true);
  $count = $s['pageCount'] ?? 0;
  if (!is_array($s) || ($s['id'] ?? '') !== $id || !is_string($s['title'] ?? null) || !is_int($count) || $count < 1 || $count > 200) fail(400, 'Données invalides.');
  for ($n = 0; $n < $count; $n++) if (!is_file("$dir.new/$n.png")) fail(409, "Page " . ($n + 1) . " manquante : relancez la publication.");
  $s['publishedAt'] = date('c');
  file_put_contents("$dir.new/score.json", json_encode($s, JSON_UNESCAPED_UNICODE));
  rmtree("$dir.old");
  if (is_dir($dir)) rename($dir, "$dir.old");
  rename("$dir.new", $dir);
  rmtree("$dir.old");
  echo json_encode(['ok' => true, 'publishedAt' => $s['publishedAt']]);
} elseif ($a === 'remove') {
  rmtree($dir);
  rmtree("$dir.new");
  echo '{"ok":true}';
} else fail(400, 'Action inconnue.');
