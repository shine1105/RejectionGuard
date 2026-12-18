import { AlertStore, defaultAlertsFile } from '../apps/api/src/alerts/store';
import { WatcherStore, defaultStateFile } from '../packages/watcher/src';

new WatcherStore(process.env.WATCHER_DB_PATH || defaultStateFile).close();
new AlertStore(process.env.ALERTS_DB_PATH || defaultAlertsFile).close();
console.log('Watcher and alert SQLite schemas are current.');
