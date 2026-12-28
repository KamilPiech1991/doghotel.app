// Style, których nie da się zapisać w StyleSheet: krój pisma, kołysanie dzwonka, obramowanie przy obsłudze klawiaturą.
import { Platform } from 'react-native';
import { fontFamily } from './Text';

export const baseUrl = (process.env.EXPO_BASE_URL ?? '').replace(/\/$/, '');

const css = `
@font-face{font-family:Figtree;font-style:normal;font-weight:300 900;font-display:swap;src:url(${baseUrl}/fonts/figtree-latin-ext.woff2) format('woff2');unicode-range:U+100-113,U+116-127,U+12A-12B,U+12E-130,U+132-137,U+139-13E,U+141-148,U+14A-14D,U+150-151,U+154-161,U+164-165,U+16A-17E,U+218-21B,U+1E9E}
@font-face{font-family:Figtree;font-style:normal;font-weight:300 900;font-display:swap;src:url(${baseUrl}/fonts/figtree-latin.woff2) format('woff2');unicode-range:U+20-7E,U+A0-AC,U+AE-FF,U+131,U+152-153,U+2C6,U+2DA,U+2DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+20AC,U+2122,U+2212}
html,body{background:#F1F6F2}
select,input,textarea,button{font-family:${fontFamily}}
:focus{outline:none}
:focus-visible{outline:3px solid #F2B632!important;outline-offset:2px}
@keyframes psotel-dzwonek{0%,42%,100%{transform:rotate(0)}6%,18%,30%{transform:rotate(13deg)}12%,24%,36%{transform:rotate(-13deg)}}
[data-dzwoni="1"]{transform-origin:50% 12%;animation:psotel-dzwonek 3.2s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){[data-dzwoni="1"]{animation:none}*{transition-duration:0s!important}}
`;

if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('psotel-css')) {
  const el = document.createElement('style');
  el.id = 'psotel-css';
  el.textContent = css;
  document.head.appendChild(el);
}
