// Dev server proxy of `npm run start:ro` (Romanian, http://localhost:4212/ro/; angular.json serve:ro): the basemap
// as for English (proxy.conf.mjs), and /en/* to the English dev server (port 4210) for the language switch.
import { basemap, otherLanguage } from './proxy.conf.mjs';

export default {
  ...basemap,
  ...otherLanguage('/en/', 4210, '/ro/', 'English'),
};
