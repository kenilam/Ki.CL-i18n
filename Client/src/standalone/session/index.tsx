import React from 'react';

// Components
import { Layout, Spinner } from 'design/components';

// Status
import { Status500 } from 'design/status';

// Hooks
import { useTranslation } from 'design/hooks';
import { useSession } from './use-session';

const Session: React.FunctionComponent<React.PropsWithChildren> = ({
  children,
}) => {
  const { t } = useTranslation('i18n');
  const { container, interactive, stage } = useSession();

  if (stage === 'failed') {
    return (
      <Status500
        message={t('session', { context: 'retry' })}
        title={t('session', { context: 'failed' })}
      />
    );
  }

  if (stage === 'ready') {
    return children;
  }

  return (
    <Layout
      alignContent='center'
      justifyContent='center'
      justifyItems='center'
      fullScreen
    >
      <main>
        {!interactive ? <Spinner in /> : null}
        <div ref={container} />
      </main>
    </Layout>
  );
};

export { Session };
