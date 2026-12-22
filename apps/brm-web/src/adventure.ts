/**
 * Entry of the adventure page (avventura.html): the same design system as the home
 * page, its bar, and the sections of the adventure. Nothing else moves here.
 */
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/titan-one/400.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/hero.css';
import './styles/page-head.css';
import './styles/adventure.css';
import './styles/enemies.css';
import './styles/closing.css';

import { mountBar } from './ui/bar';

const bar = document.querySelector<HTMLElement>('[data-bar]');
const cta = document.querySelector<HTMLElement>('[data-hero-cta]');
if (bar && cta) mountBar(bar, cta);
