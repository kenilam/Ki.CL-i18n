import React, { useEffect } from 'react';

// API
import { onEnded, onUnauthenticated, refresh } from 'api/client';

// Notifications
import { useNotificationContext } from 'notification';

import { Words } from './words';

const API = '/api';

/** Resolves once the browser holds a session, or with the words for a 401 over the page. */
const checkSession = async () => {
  if (await refresh(API)) {
    return undefined;
  }

  return {
    title: <Words context='failed' />,
    message: <Words context='cookies' />,
  };
};

/** Repairs the session when the API refuses it, and tells the visitor in the bell when their signed-in session ended. */
const Session: React.FunctionComponent<React.PropsWithChildren> = ({
  children,
}) => {
  const { push } = useNotificationContext();

  useEffect(() => {
    return onUnauthenticated(() => {
      return refresh(API);
    });
  }, []);

  useEffect(() => {
    return onEnded(() => {
      push({
        id: crypto.randomUUID(),
        level: 'WARNING',
        namespace: 'i18n',
        title: { key: 'session', values: { context: 'ended' } },
        message: { key: 'session', values: { context: 'guest' } },
      });
    });
  }, [push]);

  return children;
};

export { Session, checkSession };
