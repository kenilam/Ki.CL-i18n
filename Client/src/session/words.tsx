// Hooks
import { useTranslation } from 'design/hooks';

const Words = ({ context }: { context: 'failed' | 'cookies' }) => {
  const { t } = useTranslation('i18n');

  return t('session', { context });
};

export { Words };
