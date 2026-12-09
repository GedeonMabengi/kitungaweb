import { useTranslation } from 'react-i18next';
import { Placeholder } from '../_Placeholder';

export default function TwoFactorScreen() {
    const { t } = useTranslation();
    return <Placeholder title={t('nav.twoFactor')} />;
}
