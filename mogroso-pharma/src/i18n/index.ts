// src/i18n/index.ts
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';

import fr from './locales/fr.json';
import en from './locales/en.json';

export type Language = 'fr' | 'en';

const STORAGE_KEY = 'app.language';

function isLanguage(value: unknown): value is Language {
    return value === 'fr' || value === 'en';
}

const deviceLanguage = getLocales()[0]?.languageCode;

i18n.use(initReactI18next).init({
    resources: {
        fr: { translation: fr },
        en: { translation: en },
    },
    lng: isLanguage(deviceLanguage) ? deviceLanguage : 'fr',
    fallbackLng: 'fr',
    interpolation: { escapeValue: false },
});

/** Applique la langue choisie précédemment par l'utilisateur, s'il y en a une. */
export async function loadSavedLanguage(): Promise<void> {
    try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (isLanguage(saved)) {
            await i18n.changeLanguage(saved);
        }
    } catch {
        // Stockage indisponible : on garde la langue du téléphone.
    }
}

export async function setLanguage(language: Language): Promise<void> {
    await i18n.changeLanguage(language);
    try {
        await AsyncStorage.setItem(STORAGE_KEY, language);
    } catch {
        // Le choix restera actif jusqu'au prochain redémarrage.
    }
}

/** Locale à utiliser pour formater dates et nombres selon la langue active. */
export function dateLocale(): string {
    return i18n.language === 'en' ? 'en-US' : 'fr-FR';
}

export default i18n;
