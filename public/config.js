/* global window */
// Runtime configuration for Tianshu web (public non-secret fields only).
// Deployments may override /config.js with environment-specific values.
window.__STELLAR_CONFIG__ = window.__STELLAR_CONFIG__ || Object.freeze({
  permissionEnvironment: 'local',
  permissionNamespace: 'default',
  // oauthConfig: {},
});
