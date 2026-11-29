const UNITS = {
  api: {
    address: '/api',
    env: 'KICL_API_CLIENT_URL',
    url: 'https://dev.ki-cl.com/api',
  },
  design: {
    address: '/design',
    env: 'KICL_DESIGN_URL',
    url: 'https://dev.ki-cl.com/design',
  },
  i18n: {
    address: '/i18n',
    env: 'KICL_I18N_URL',
    url: 'http://localhost:3501',
  },
} as const;

const DEV = {
  assets: 'https://dev.ki-cl.com',
  api: 'https://dev.ki-cl.com/api',
  siteKey: '0x4AAAAAAFC1PtVlhJLRH6zl',
} as const;

export { DEV, UNITS };
