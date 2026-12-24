// Keep the API and the web proxy in one foreground session.
const api = Bun.spawn([process.execPath, 'apps/api/src/index.ts'], {
  stdout: 'inherit',
  stderr: 'inherit',
});
const web = Bun.spawn(
  [
    'node',
    'node_modules/vite/bin/vite.js',
    '--config',
    'apps/web/vite.config.ts',
    '--strictPort',
    ...Bun.argv.slice(2),
  ],
  {
    stdout: 'inherit',
    stderr: 'inherit',
  },
);
function stop() {
  for (const child of [api, web]) if (child.exitCode === null) child.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
const code = await Promise.race([api.exited, web.exited]);
stop();
await Promise.all([api.exited, web.exited]);
process.exitCode = code;
export {};
