/**
 * PM2 on a VPS (docs/DEPLOYMENT.md). One process in fork mode: rate-limit counters stay in memory,
 * which is right for a single process (set UPSTASH_REDIS_* before running more than one).
 * There is no worker and nothing for cron: the app runs no background tasks.
 *
 *   pm2 start ecosystem.config.cjs     first time
 *   pm2 reload beautydesk-web          after each release
 *   pm2 save && pm2 startup            start again after a reboot
 */
module.exports = {
  apps: [
    {
      name: "beautydesk-web",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000 -H 127.0.0.1",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
      max_memory_restart: "1G",
      // let open requests (uploads, payments) finish before a reload stops the old process
      kill_timeout: 10000,
      time: true,
    },
  ],
};
