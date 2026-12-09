// src/components/ui/Chip.tsx
import * as React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

const P = {
    fg: '#18181B',
    border: '#E4E4E7',
    activeFg: '#FFFFFF',
    disabled: '#A1A1AA',
};

export type ChipProps = {
    label: string;
    selected?: boolean;
    disabled?: boolean;
    onPress?: () => void;
};

/** Pastille sélectionnable (choix d'une forme de vente, d'une langue…). */
export function Chip({ label, selected = false, disabled = false, onPress }: ChipProps) {
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            hitSlop={4}
            style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                disabled && styles.chipDisabled,
                pressed && { opacity: 0.8 },
            ]}
        >
            <Text style={[styles.label, selected && styles.labelSelected, disabled && styles.labelDisabled]}>
                {label}
            </Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    chip: {
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: P.border,
        backgroundColor: '#FFFFFF',
    },
    chipSelected: { backgroundColor: P.fg, borderColor: P.fg },
    chipDisabled: { opacity: 0.5 },
    label: { fontSize: 13, color: P.fg },
    labelSelected: { color: P.activeFg, fontWeight: '600' },
    labelDisabled: { color: P.disabled },
});
