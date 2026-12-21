// pm2 entry for the repDepot assistant, next to `bebedepot-api`:
//   cd ~/repDepot/assistant && pm2 start deploy/ecosystem.config.cjs && pm2 save
// Settings come from assistant/.env (see .env.example).
module.exports = {
  apps: [
    {
      name: 'repdepot-assistant',
      cwd: __dirname + '/..',
      script: '.venv/bin/python',
      args: '-m repdepot_assistant',
      interpreter: 'none',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      // the speech model takes ~250-400 MB once loaded; restart if something leaks
      max_memory_restart: '900M',
      env: { PYTHONUNBUFFERED: '1', OMP_NUM_THREADS: '2' },
    },
  ],
};
