import React from 'react';

// API
import { Provider } from 'api/client';

// Notifications
import { Notification, NotificationProvider } from 'notification';

// Routes
import { Route, Router } from 'design/router';

// Hooks
import { useResponsive } from 'design/hooks';

import { Header } from './header';
import { Page } from './page';
import { Session, checkSession } from './session';

// On its own the page has no site for a notice to link into, so notices show unlinked.
const resolve = () => {
  return undefined;
};

/** Stands in for Ki.CL when this runs on its own: a session, an API client and a router around the page. */
const App: React.FunctionComponent = () => {
  // Ki.CL's header applies the theme; without that header, the stand-in does it.
  useResponsive();

  return (
    <>
      <Header />
      <Provider>
        <NotificationProvider resolve={resolve}>
          <Session>
            <Router>
              <Route
                path='/'
                protectedBy={checkSession}
                element={
                  <>
                    <Page />
                    <Notification />
                  </>
                }
              />
            </Router>
          </Session>
        </NotificationProvider>
      </Provider>
    </>
  );
};

export { App };
