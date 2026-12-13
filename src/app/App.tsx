// Placeholder owned by W2a (will be replaced). Renders the prediction as text so the build works.
import { prediction, logStart, logEnd } from 'src/data/store';
import { BRAND, COPY } from 'src/brand';

export function App() {
  const p = prediction.value;
  return (
    <main>
      <h1>{BRAND.name}</h1>
      <button onClick={() => (p.currentPeriod ? logEnd() : logStart())}>
        {p.currentPeriod ? COPY.today.endButton : COPY.today.startButton}
      </button>
      <pre>{JSON.stringify(p, null, 2)}</pre>
    </main>
  );
}
