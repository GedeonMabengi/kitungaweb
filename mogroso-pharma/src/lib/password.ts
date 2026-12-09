// src/lib/password.ts
// Hachage des mots de passe : PBKDF2-SHA256 avec sel aléatoire.
// Format stocké : "pbkdf2_sha256$<itérations>$<sel hex>$<hash hex>".
import { pbkdf2Async } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import * as Crypto from 'expo-crypto';

// ponytail: 20 000 itérations pour rester sous ~2 s sur un téléphone d'entrée de gamme (JS pur sous Hermes).
// Augmenter cette valeur suffit : chaque hash garde son propre nombre d'itérations.
const ITERATIONS = 20_000;
const PREFIX = 'pbkdf2_sha256';

export const MIN_PASSWORD_LENGTH = 8;

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
    const key = await pbkdf2Async(sha256, password, salt, { c: iterations, dkLen: 32, asyncTick: 20 });
    return bytesToHex(key);
}

export async function hashPassword(password: string): Promise<string> {
    const salt = Crypto.getRandomBytes(16);
    return `${PREFIX}$${ITERATIONS}$${bytesToHex(salt)}$${await derive(password, salt, ITERATIONS)}`;
}

/** Comparaison en temps constant pour ne pas révéler la position de la première différence. */
function safeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
    if (!stored) return false;
    const [prefix, iterations, saltHex, hashHex] = stored.split('$');
    if (prefix !== PREFIX || !iterations || !saltHex || !hashHex) return false;
    const candidate = await derive(password, hexToBytes(saltHex), Number(iterations));
    return safeEqual(candidate, hashHex);
}
