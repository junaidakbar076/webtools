# VPS deployment

The app and signaling worker run directly on the VPS under systemd. The static
app listens on `127.0.0.1:8083`; the Node.js signaling service listens on
`127.0.0.1:8788`. The app server forwards only `/room/<six-digit-code>` WebSocket
upgrades to the worker. Neither service needs an inbound public port.

The production app uses its current origin for signaling, so WebSocket traffic
uses the same public hostname and reaches the VPS service through the app
server's private proxy. Configure your VPS reverse proxy or tunnel to route the
public hostname to the app port.
