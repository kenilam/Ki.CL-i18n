import React from 'react';

// Components
import { Layout, Spinner } from 'design/components';

// Status
import { Status500 } from 'design/status';

// Hooks
import { useTranslation } from 'design/hooks';
import { useSession } from './use-session';

/** Starts an anonymous session before rendering its children. */
const Session: React.FunctionComponent<React.PropsWithChildren> = ({
  children,
}) => {
  const { t } = useTranslation('i18n');
  const stage = useSession();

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
    // One full-screen box, so the spinner centres on the page.
    <Layout
      alignContent='center'
      justifyContent='center'
      justifyItems='center'
      fullScreen
    >
      <main>
        <Spinner in />
      </main>
    </Layout>
  );
};

export { Session };
