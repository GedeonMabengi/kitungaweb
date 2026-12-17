<?php

/**
 * Fusionne le contenu des fichiers texte d'un dossier vers un fichier unique via CMD.
 */
function fusionnerDepuisCmd(array $argv): int
{
    $dossierSource = null;
    $fichierSortie = __DIR__ . '/code_complet.txt';
    $extensions = ['txt', 'php', 'html', 'css', 'js', 'json', 'sql', 'md'];
    $recursif = true;

    // Parcours des arguments passés en ligne de commande
    for ($i = 1; $i < count($argv); $i++) {
        $arg = $argv[$i];

        if ($arg === '--help' || $arg === '-h') {
            afficherAide();
            return 0;
        }

        if ($arg === '--no-recursive') {
            $recursif = false;
            continue;
        }

        if (str_starts_with($arg, '--ext=')) {
            $liste = substr($arg, 6);
            $extensions = array_filter(array_map(
                static fn(string $ext): string => strtolower(ltrim(trim($ext), '.')),
                explode(',', $liste)
            ));
            continue;
        }

        if (str_starts_with($arg, '--out=')) {
            $fichierSortie = substr($arg, 6);
            continue;
        }

        // Premier argument positionnel : dossier source
        if ($dossierSource === null && !str_starts_with($arg, '--')) {
            $dossierSource = $arg;
            continue;
        }

        // Deuxième argument positionnel (optionnel) : fichier de sortie
        if ($fichierSortie === __DIR__ . '/code_complet.txt' && !str_starts_with($arg, '--')) {
            $fichierSortie = $arg;
            continue;
        }
    }

    if ($dossierSource === null) {
        fwrite(STDERR, "Erreur : veuillez indiquer le chemin du dossier source.\n\n");
        afficherAide();
        return 1;
    }

    if (!is_dir($dossierSource)) {
        fwrite(STDERR, "Erreur : le dossier '$dossierSource' n'existe pas.\n");
        return 1;
    }

    // Crée le dossier parent du fichier de sortie si nécessaire
    $dossierSortie = dirname($fichierSortie);
    if (!is_dir($dossierSortie) && !mkdir($dossierSortie, 0777, true) && !is_dir($dossierSortie)) {
        fwrite(STDERR, "Erreur : impossible de créer le dossier de sortie '$dossierSortie'.\n");
        return 1;
    }

    $handleSortie = fopen($fichierSortie, 'w');
    if ($handleSortie === false) {
        fwrite(STDERR, "Erreur : impossible d'ouvrir '$fichierSortie' en écriture.\n");
        return 1;
    }

    $cheminSortieAbsolu = realpath($fichierSortie);

    $iterator = $recursif
        ? new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dossierSource, RecursiveDirectoryIterator::SKIP_DOTS)
        )
        : new DirectoryIterator($dossierSource);

    $compteur = 0;

    foreach ($iterator as $fichier) {
        if (!$fichier->isFile()) {
            continue;
        }

        $cheminFichier = $fichier->getRealPath();
        if ($cheminFichier === false || $cheminFichier === $cheminSortieAbsolu) {
            continue;
        }

        $extension = strtolower($fichier->getExtension());
        if (!in_array($extension, $extensions, true)) {
            continue;
        }

        $contenu = file_get_contents($cheminFichier);
        if ($contenu === false) {
            fwrite(STDERR, "Attention : impossible de lire '$cheminFichier'.\n");
            continue;
        }

        $separateur = "\n" . str_repeat('=', 60) . "\n"
            . "FICHIER : " . $cheminFichier . "\n"
            . str_repeat('=', 60) . "\n\n";

        fwrite($handleSortie, $separateur . $contenu . "\n");
        $compteur++;
        echo "[OK] $cheminFichier\n";
    }

    fclose($handleSortie);
    echo "\nTerminé : $compteur fichier(s) fusionné(s) dans '$fichierSortie'.\n";
    return 0;
}

function afficherAide(): void
{
    echo <<<AIDE
    Usage :
      php fusionner.php <dossier_source> [fichier_sortie] [options]

    Options :
      --out=CHEMIN       Définit le fichier de sortie
      --ext=txt,php,js   Filtre uniquement ces extensions (séparées par des virgules)
      --no-recursive     Ignore les sous-dossiers
      -h, --help         Affiche cette aide

    AIDE;
}

exit(fusionnerDepuisCmd($argv));
