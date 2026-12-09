// src/screens/admin/users/UserForm.tsx
import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareScrollView';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Checkbox } from '../../../components/ui/Checkbox';
import { FormField } from '../../../components/forms/FormField';
import AlertError from '../../../components/forms/AlertError';
import { useForm } from '../../../hooks/useForm';
import { UsersRepo } from '../../../data/repositories/users.repo';
import { MIN_PASSWORD_LENGTH } from '../../../lib/password';
import { useOrganizationStore } from '../../../store/organization.store';
import {
    AVAILABLE_ROLES,
    type UserWithRoles,
} from '../../../data/types/user';
import type { RootStackParamList } from '../../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type FormData = {
    name: string;
    email: string;
    phone: string;
    password: string;
    password_confirmation: string;
    role: string;
    is_active: boolean;
};

export default function UserForm({
    mode,
    user,
}: {
    mode: 'create' | 'edit';
    user?: UserWithRoles | null;
}) {
    const navigation = useNavigation<Nav>();
    const isEditing = mode === 'edit';
    const { t } = useTranslation();
    const orgId = useOrganizationStore((s) => s.organization?.id ?? null);

    const [globalErrors, setGlobalErrors] = React.useState<string[]>([]);

    const form = useForm<FormData>({
        name: user?.name ?? '',
        email: user?.email ?? '',
        phone: user?.phone ?? '',
        password: '',
        password_confirmation: '',
        role: user?.role_names[0] ?? '',
        is_active: user?.is_active === 0 ? false : true,
    });

    const validate = (): boolean => {
        const e: typeof form.errors = {};
        if (!form.data.name.trim()) e.name = t('validation.nameRequired');
        if (!form.data.email.trim()) e.email = t('validation.emailRequired');
        else if (!/^\S+@\S+\.\S+$/.test(form.data.email))
            e.email = t('validation.emailInvalid');
        if (!isEditing && !form.data.password)
            e.password = t('validation.passwordRequired');
        if (form.data.password && form.data.password.length < MIN_PASSWORD_LENGTH)
            e.password = t('validation.passwordTooShort', { n: MIN_PASSWORD_LENGTH });
        if (
            form.data.password &&
            form.data.password !== form.data.password_confirmation
        ) {
            e.password_confirmation = t('validation.passwordMismatch');
        }
        if (!form.data.role) e.role = t('validation.roleRequired');
        form.setErrors(e);
        return Object.keys(e).length === 0;
    };

    const submit = async () => {
        setGlobalErrors([]);
        if (!validate()) return;

        form.setProcessing(true);
        try {
            const common = {
                name: form.data.name.trim(),
                email: form.data.email.trim(),
                phone: form.data.phone.trim() || null,
                role: form.data.role,
                is_active: form.data.is_active,
            };

            if (isEditing && user) {
                await UsersRepo.update(user.id, {
                    ...common,
                    password: form.data.password || null,
                });
            } else {
                await UsersRepo.create({
                    ...common,
                    organization_id: orgId,
                    password: form.data.password,
                });
            }
            navigation.goBack();
        } catch (e) {
            setGlobalErrors([
                e instanceof Error ? e.message : t('common.saveError'),
            ]);
        } finally {
            form.setProcessing(false);
        }
    };

    return (
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
            {globalErrors.length > 0 ? (
                <AlertError errors={globalErrors} title={t('common.error')} />
            ) : null}

            <FormField label={t('common.name')} error={form.errors.name}>
                <Input
                    value={form.data.name}
                    onChangeText={(v) => form.setData('name', v)}
                    placeholder={t('users.fullName')}
                    invalid={!!form.errors.name}
                />
            </FormField>

            <FormField label={t('common.email')} error={form.errors.email}>
                <Input
                    value={form.data.email}
                    onChangeText={(v) => form.setData('email', v)}
                    placeholder={t('users.emailPlaceholder')}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    invalid={!!form.errors.email}
                />
            </FormField>

            <FormField label={t('common.phone')} error={form.errors.phone}>
                <Input
                    value={form.data.phone}
                    onChangeText={(v) => form.setData('phone', v)}
                    placeholder="+243…"
                    keyboardType="phone-pad"
                />
            </FormField>

            <FormField label={t('users.role')} error={form.errors.role}>
                <Select
                    value={form.data.role}
                    onValueChange={(v) => form.setData('role', v)}
                    placeholder={t('users.chooseRole')}
                    title={t('users.role')}
                    options={AVAILABLE_ROLES.map((r) => ({
                        label: t(`enums.role.${r}`),
                        value: r,
                    }))}
                />
            </FormField>

            <FormField
                label={isEditing ? t('users.newPasswordOptional') : t('users.password')}
                error={form.errors.password}
            >
                <Input
                    value={form.data.password}
                    onChangeText={(v) => form.setData('password', v)}
                    placeholder={isEditing ? t('users.leaveEmpty') : '••••••'}
                    secureTextEntry
                    autoCapitalize="none"
                    invalid={!!form.errors.password}
                />
            </FormField>

            <FormField
                label={t('users.passwordConfirmation')}
                error={form.errors.password_confirmation}
            >
                <Input
                    value={form.data.password_confirmation}
                    onChangeText={(v) => form.setData('password_confirmation', v)}
                    placeholder="••••••"
                    secureTextEntry
                    autoCapitalize="none"
                    invalid={!!form.errors.password_confirmation}
                />
            </FormField>

            <View style={styles.row}>
                <Checkbox
                    checked={form.data.is_active}
                    onCheckedChange={(v) => form.setData('is_active', v)}
                    label={t('users.isActive')}
                />
            </View>

            <View style={styles.actions}>
                <Button
                    variant="outline"
                    onPress={() => navigation.goBack()}
                    style={{ flex: 1 }}
                >
                    {t('common.cancel')}
                </Button>
                <Button
                    onPress={submit}
                    loading={form.processing}
                    style={{ flex: 1 }}
                >
                    {isEditing ? t('common.update') : t('users.create')}
                </Button>
            </View>
        </KeyboardAwareScrollView>
    );
}

const styles = StyleSheet.create({
    content: {
        padding: 16,
        paddingBottom: 40,
        gap: 16,
        backgroundColor: '#FAFAFA',
    },
    row: { flexDirection: 'row', alignItems: 'center' },
    actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
