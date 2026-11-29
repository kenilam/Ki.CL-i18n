import React from 'react';

// API
import { Provider } from 'api/client';

// Routes
import { Route, Router } from 'design/router';

// Hooks
import { useResponsive } from 'design/hooks';

import { Header } from './header';
import { Page } from './page';
import { Session } from './session';

/** Stands in for Ki.CL when this runs on its own: a session, an API client and a router around the page. */
const Standalone: React.FunctionComponent = () => {
  // Ki.CL's header applies the theme; without that header, the stand-in does it.
  useResponsive();

  return (
    <>
      <Header />
      <Session>
        <Provider>
          <Router>
            <Route path='/' element={<Page />} />
          </Router>
        </Provider>
      </Session>
    </>
  );
};

export { Standalone };
