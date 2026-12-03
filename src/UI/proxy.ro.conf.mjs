// Dev server proxy of `npm run start:ro` (Romanian, http://localhost:4212/ro/; angular.json serve:ro): the basemap
// as for English (proxy.conf.mjs), and /en/* to the English dev server (port 4210) for the language switch.
import { basemap } from './proxy.conf.mjs';

export default {
  ...basemap,
  '/en/': { target: 'http://127.0.0.1:4210' },
};
