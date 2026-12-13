import { COPY } from 'src/brand';
import { showToast } from 'src/app/toast';
import { eggSheet, markFound, playFx } from './state';

const E = COPY.eggs;

export function openLetter() { markFound('letter'); eggSheet.value = 'letter'; }
export function openTogether() { markFound('together'); eggSheet.value = 'together'; }
export function openCredits() { markFound('credits'); eggSheet.value = 'credits'; }

export function blush(at: { x: number; y: number }) {
  markFound('blush');
  playFx('mark', at);
  showToast(E.blushToast, { duration: 4200 });
}

export function heartsRain() {
  markFound('rain');
  playFx('rain');
  showToast(E.rainToast, { duration: 3600 });
}

export function wish() {
  markFound('wish');
  showToast(E.wishToast, { duration: 6000 });
}
