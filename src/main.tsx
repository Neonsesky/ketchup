import { render } from 'preact';
import 'src/styles/tokens.css';
import 'src/styles/base.css';
import { App } from 'src/app/App';
import { initStore } from 'src/data/store';

initStore();
render(<App />, document.getElementById('app')!);
