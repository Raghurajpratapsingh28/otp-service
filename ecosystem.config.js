module.exports = {
  apps: [
    {
      name: "otp-service",
      script: "src/server.js",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
      },
      max_memory_restart: "200M",
    },
  ],
};
