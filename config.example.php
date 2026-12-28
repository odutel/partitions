<?php
// Copier en config.php (jamais dans Git) et remplacer les deux secrets par des valeurs longues et aléatoires.
// Pour en générer : php -r "echo bin2hex(random_bytes(12)), PHP_EOL, 'pub-', bin2hex(random_bytes(24)), PHP_EOL;"
return [
  // dossier des partitions publiées, de préférence hors de la racine web.
  // Ici : l'app est dans www/partitions/ et les données dans le dossier « partitions » à côté de www.
  'data' => dirname(__DIR__, 2) . '/partitions',
  // code chorale : lecture seule, contenu dans le lien envoyé aux choristes
  'code' => 'REMPLACER-par-24-caracteres-aleatoires',
  // clé de publication : à mettre dans un fichier texte, chargé dans l'app comme la clé Claude
  'key' => 'pub-REMPLACER-par-48-caracteres-aleatoires',
];
