import { createVault } from './vault';

/** The app's one vault (reads/writes the real 'ketchup' database). Tests build their own with createVault. */
export const vault = createVault();
