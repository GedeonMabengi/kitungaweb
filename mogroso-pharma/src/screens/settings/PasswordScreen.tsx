import { useTranslation } from 'react-i18next';
import { Placeholder } from '../_Placeholder';

export default function PasswordScreen() {
    const { t } = useTranslation();
    return <Placeholder title={t('nav.password')} />;
}
