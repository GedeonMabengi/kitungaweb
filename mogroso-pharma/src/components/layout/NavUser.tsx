// src/components/layout/NavUser.tsx
import * as React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronsUpDown } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';

import { setLanguage, type Language } from '../../i18n';

import { useSessionStore } from '../../store/session.store';
import { Avatar } from '../ui/Avatar';
import { BottomSheet, BottomSheetBody } from '../ui/BottomSheet';
import { UserInfo } from './UserInfo';

const P = {
    fg: '#18181B',
    muted: '#71717A',
    border: '#E4E4E7',
};

export function NavUser() {
    const user = useSessionStore((s) => s.user);
    const signOut = useSessionStore((s) => s.signOut);
    const navigation = useNavigation<any>();
    const [open, setOpen] = React.useState(false);
    const { t, i18n } = useTranslation();

    if (!user) return null;

    return (
        <>
            <Pressable
                onPress={() => setOpen(true)}
                style={({ pressed }) => [
                    styles.row,
                    pressed && { opacity: 0.7 },
                ]}
            >
                <UserInfo
                    user={{
                        name: user.name ?? '',
                        email: user.email ?? '',
                    }}
                />
                <ChevronsUpDown size={16} color={P.muted} />
            </Pressable>

            <BottomSheet
                visible={open}
                onClose={() => setOpen(false)}
                maxHeightRatio={0.6}
            >
                <View style={styles.sheetHeader}>
                    <Avatar
                        name={user.name ?? ''}
                        size={40}
                    />
                    <View style={styles.sheetHeaderText}>
                        <Text style={styles.sheetName} numberOfLines={1}>
                            {user.name}
                        </Text>
                        <Text style={styles.sheetEmail} numberOfLines={1}>
                            {user.email}
                        </Text>
                    </View>
                </View>

                <BottomSheetBody>
                    <View style={styles.languageRow}>
                        <Text style={styles.menuItemLabel}>{t('userMenu.language')}</Text>
                        <View style={styles.languageChoices}>
                            {LANGUAGES.map((lang) => {
                                const active = i18n.language === lang.code;
                                return (
                                    <Pressable
                                        key={lang.code}
                                        onPress={() => setLanguage(lang.code)}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected: active }}
                                        style={[
                                            styles.languageChip,
                                            active && styles.languageChipActive,
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.languageChipText,
                                                active && styles.languageChipTextActive,
                                            ]}
                                        >
                                            {lang.label}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                    <MenuItem
                        label={t('userMenu.settings')}
                        onPress={() => {
                            setOpen(false);
                            navigation.navigate('Settings.Profile');
                        }}
                    />
                    <MenuItem
                        label={t('userMenu.logout')}
                        danger
                        onPress={() => {
                            setOpen(false);
                            signOut();
                        }}
                    />
                </BottomSheetBody>
            </BottomSheet>
        </>
    );
}

const LANGUAGES: { code: Language; label: string }[] = [
    { code: 'fr', label: 'Français' },
    { code: 'en', label: 'English' },
];

function MenuItem({
    label,
    onPress,
    danger = false,
}: {
    label: string;
    onPress: () => void;
    danger?: boolean;
}) {
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [
                styles.menuItem,
                pressed && { backgroundColor: '#F4F4F5' },
            ]}
        >
            <Text
                style={[
                    styles.menuItemLabel,
                    danger && { color: '#DC2626' },
                ]}
            >
                {label}
            </Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 20,
        paddingBottom: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: P.border,
    },
    sheetHeaderText: { flex: 1, gap: 2 },
    sheetName: { fontSize: 15, fontWeight: '600', color: P.fg },
    sheetEmail: { fontSize: 13, color: P.muted },
    menuItem: {
        paddingHorizontal: 12,
        paddingVertical: 14,
        borderRadius: 8,
    },
    menuItemLabel: { fontSize: 15, color: P.fg },
    languageRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    languageChoices: { flexDirection: 'row', gap: 8 },
    languageChip: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: P.border,
    },
    languageChipActive: { backgroundColor: P.fg, borderColor: P.fg },
    languageChipText: { fontSize: 13, color: P.fg },
    languageChipTextActive: { color: '#FFFFFF', fontWeight: '600' },
});