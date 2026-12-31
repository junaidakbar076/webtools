# Privakit

Privacy first browser tool suite built with React, Vite and TypeScript. Files are handled in the browser; the signaling worker only forwards ephemeral WebRTC signaling messages and never accepts file bytes.

## Try Privakit

[Open the public app](https://scores-modes-voltage-qld.trycloudflare.com/)

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install` and `npm run dev`.
3. Build with `npm run build` and preview with `npm run preview`.
4. Deploy the app and signaling service to your VPS with the setup in [`deploy/README.md`](deploy/README.md). `public/_headers` applies COOP/COEP for FFmpeg WebAssembly.

## P2P signaling

The Node.js signaling service runs on the VPS alongside the static app. For local use run `npm run dev:full`; Vite uses `ws://localhost:8787` for signaling in development.

The signaling service relays WebSocket signaling for each six digit code, allows at most two users per room, and does not persist payloads or file data. Use a TURN service in restrictive networks by setting `VITE_TURN_URL`, `VITE_TURN_USERNAME` and `VITE_TURN_CREDENTIAL` and adding your credentials to the peer ICE server configuration.

## VPS deployment

The app and local signaling worker run as systemd services on the VPS. Deployment details and public routing requirements are in [`deploy/README.md`](deploy/README.md).

## Tool notes

Heavy PDF, QR scanning, FFmpeg and background removal code is loaded from tool routes or on demand. Browser support, memory and cross origin isolation determine availability of WebAssembly and direct file saving. P2P transfer uses WebRTC encrypted data channels. The receiving browser can save the delivered blob through the download link.
