import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import {
  ToolFrame,
  DropZone,
  ProgressBar,
  CopyButton,
  DownloadCard,
  ErrorBanner,
} from "../components/Shared";
const signal =
  import.meta.env.VITE_SIGNAL_URL ||
  (import.meta.env.DEV ? "ws://localhost:8787" : location.origin);
function RoomQR({ value }: { value: string }) {
  const [image, setImage] = useState("");
  useEffect(() => {
    let current = true;
    QRCode.toDataURL(value, {
      width: 160,
      margin: 1,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (current) setImage(url);
      })
      .catch(() => {
        if (current) setImage("");
      });
    return () => {
      current = false;
    };
  }, [value]);
  return image ? (
    <img className="qr room-qr" src={image} alt="Scan to join this room" />
  ) : null;
}
export function P2P({ text }: { text: boolean }) {
  const [code, C] = useState(""),
    [role, R] = useState(""),
    [status, S] = useState("idle"),
    [err, E] = useState(""),
    [file, F] = useState<File | null>(null),
    [progress, P] = useState(0),
    [received, V] = useState<Blob | null>(null),
    [msg, M] = useState(""),
    [chat, H] = useState<string[]>([]),
    [roomNotice, N] = useState(""),
    [sendState, SS] = useState<"idle" | "sending" | "sent">("idle");
  const pc = useRef<RTCPeerConnection | null>(null),
    ws = useRef<WebSocket | null>(null),
    dc = useRef<RTCDataChannel | null>(null),
    pending = useRef<RTCIceCandidateInit[]>([]),
    sendLock = useRef(false);
  const [joining, J] = useState(false);
  const [roomReady, Q] = useState(false);
  const started = useRef(false);
  const offered = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const room = params.get("room");
    if (room) {
      C(room.replace(/\D/g, "").slice(0, 6));
      R("answerer");
      J(true);
      Q(true);
      return;
    }
    const freshCode = String(Math.floor(100000 + Math.random() * 900000));
    C(freshCode);
    R("offerer");
    Q(true);
  }, []);
  useEffect(() => {
    if (roomReady && code) connect(code, role);
    return () => {
      ws.current?.close();
      resetPeer();
    };
  }, [roomReady, code, role]);
  function connect(roomCode = code, connectRole = role) {
    if (started.current) return;
    if (!/^\d{6}$/.test(roomCode)) {
      E("Enter a six digit room code.");
      return;
    }
    E("");
    started.current = true;
    S("connecting");

    const sock = new WebSocket(
      `${signal.replace(/^http/, "ws")}/room/${roomCode}`,
    );
    ws.current = sock;

    sock.onopen = async () => {
      // 3. Session-scoped peer + handlers live inside sock.onopen
      let peer = createPeer(sock, connectRole);

      const createOffer = async () => {
        if (offered.current) return;
        offered.current = true;
        peer = createPeer(sock, connectRole);

        const ch = peer.createDataChannel("privakit", { ordered: true });
        setup(ch, connectRole);
        await peer.setLocalDescription(await peer.createOffer());
        sock.send(
          JSON.stringify({ type: "offer", sdp: peer.localDescription }),
        );
      };

      sock.send(JSON.stringify({ type: "hello" }));

      sock.onmessage = async (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "hello" && connectRole === "offerer") {
          N("Someone joined your room. Connecting…");
          S("connecting");
          await createOffer();
          return;
        }
        if (m.type === "offer") {
          peer = createPeer(sock, connectRole);
          await peer.setRemoteDescription(m.sdp);
          for (const c of pending.current) await peer.addIceCandidate(c);
          pending.current = [];
          const ans = await peer.createAnswer();
          await peer.setLocalDescription(ans);
          sock.send(
            JSON.stringify({ type: "answer", sdp: peer.localDescription }),
          );
        } else if (m.type === "answer") {
          await peer.setRemoteDescription(m.sdp);
          for (const c of pending.current) await peer.addIceCandidate(c);
          pending.current = [];
        } else if (m.type === "candidate") {
          if (peer.remoteDescription) await peer.addIceCandidate(m.candidate);
          else pending.current.push(m.candidate);
        }
      };

      sock.onclose = () => {
        resetPeer();
        started.current = false;
        S("idle");
      };

      S("waiting");
    };

    sock.onerror = () => {
      E(
        "Could not connect to the VPS signaling server. Check that the server is running and reachable.",
      );
      S("idle");
      started.current = false;
    };
  }
  function setup(ch: RTCDataChannel, connectRole: string) {
    dc.current = ch;
    ch.binaryType = "arraybuffer";
    ch.bufferedAmountLowThreshold = 65536;
    ch.onopen = () => {
      S("connected");
      N(
        connectRole === "offerer"
          ? "Guest connected. Ready to share."
          : "Connected to the room owner. Ready to share.",
      );
    };
    let chunks: BlobPart[] = [],
      meta: any = null;
    ch.onmessage = (e) => {
      if (typeof e.data === "string") {
        const m = JSON.parse(e.data);
        if (m.kind === "manifest") {
          meta = m;
          chunks = [];
          P(0);
        } else if (m.kind === "text") {
          H((x) => [...x, m.value]);
        }
      } else {
        chunks.push(e.data);
        P(Math.min(100, (chunks.length / meta.totalChunks) * 100));
        if (chunks.length === meta.totalChunks)
          V(new Blob(chunks, { type: meta.type }));
      }
    };
  }
  function resetPeer() {
    offered.current = false;
    pending.current = [];
    if (dc.current) {
      dc.current.onopen = null;
      dc.current.onmessage = null;
      dc.current.close();
      dc.current = null;
    }
    if (pc.current) {
      pc.current.onicecandidate = null;
      pc.current.ondatachannel = null;
      pc.current.onconnectionstatechange = null;
      pc.current.close();
      pc.current = null;
    }
  }
  function createPeer(sock: WebSocket, connectRole: string) {
    resetPeer();
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pc.current = peer;

    peer.onconnectionstatechange = () => {
      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "closed" ||
        peer.connectionState === "disconnected"
      ) {
        S("waiting");
      }
    };
    peer.onicecandidate = (e) => {
      if (e.candidate && sock.readyState === WebSocket.OPEN) {
        sock.send(
          JSON.stringify({ type: "candidate", candidate: e.candidate }),
        );
      }
    };
    peer.ondatachannel = (e) => setup(e.channel, connectRole);
    return peer;
  }
  async function send() {
    if (!file || !dc.current || sendLock.current || sendState !== "idle")
      return;
    sendLock.current = true;
    SS("sending");
    E("");
    const ch = dc.current,
      size = 65536,
      total = Math.ceil(file.size / size);
    try {
      ch.send(
        JSON.stringify({
          kind: "manifest",
          name: file.name,
          size: file.size,
          type: file.type,
          totalChunks: total,
        }),
      );
      for (let i = 0; i < total; i++) {
        if (ch.bufferedAmount > 524288)
          await new Promise<void>((r) => {
            ch.onbufferedamountlow = () => r();
          });
        ch.send(await file.slice(i * size, (i + 1) * size).arrayBuffer());
        P(((i + 1) / total) * 100);
      }
      P(100);
      SS("sent");
    } catch (e) {
      E(e instanceof Error ? e.message : String(e));
      SS("idle");
    } finally {
      sendLock.current = false;
    }
  }
  function say() {
    dc.current?.send(JSON.stringify({ kind: "text", value: msg }));
    H((x) => [...x, `You: ${msg}`]);
    M("");
  }
  useEffect(
    () => () => {
      dc.current?.close();
      pc.current?.close();
      ws.current?.close();
    },
    [],
  );
  return (
    <ToolFrame
      title={text ? "Live Text & Link Share" : "P2P File Transfer"}
      description="Connect devices through ephemeral signaling, then send directly over an encrypted WebRTC data channel."
    >
      <div className="stack">
        {joining ? (
          <div className="row">
            <input
              placeholder="6 digit room pin"
              maxLength={6}
              value={code}
              onChange={(e) => C(e.target.value.replace(/\D/g, ""))}
            />
            <button
              onClick={() => {
                R("answerer");
                connect(code, "answerer");
              }}
            >
              Join room
            </button>
            <button
              className="secondary"
              onClick={() => {
                started.current = false;
                offered.current = false;
                J(false);
                C(String(Math.floor(100000 + Math.random() * 900000)));
                R("offerer");
                Q(true);
              }}
            >
              Create my room
            </button>
          </div>
        ) : (
          <div className="row">
            <span>
              Your room pin: <strong>{code}</strong>
            </span>
            <CopyButton
              value={`${location.origin}/${text ? "text-share" : "transfer"}?room=${code}`}
            />
            <RoomQR
              value={`${location.origin}/${text ? "text-share" : "transfer"}?room=${code}`}
            />
            <button
              className="secondary"
              onClick={() => {
                started.current = false;
                offered.current = false;
                J(true);
                Q(false);
                C("");
              }}
            >
              Join a room
            </button>
          </div>
        )}
        <div className="row">
          <span>
            Status:{" "}
            {status === "waiting" && role === "offerer"
              ? "Waiting for someone to join"
              : status}
          </span>
        </div>
        {roomNotice && (
          <div className="row" role="status" aria-live="polite">
            <strong>{roomNotice}</strong>
          </div>
        )}
        {err && <ErrorBanner>{err}</ErrorBanner>}
        {status === "connected" && text && (
          <>
            <div className="row">
              <input
                value={msg}
                onChange={(e) => M(e.target.value)}
                placeholder="Type a message or link"
              />
              <button onClick={say}>Send</button>
            </div>
            {chat.map((m, i) => (
              <div className="row" key={i}>
                {m}
                <CopyButton value={m} />
              </div>
            ))}
          </>
        )}
        {status === "connected" && !text && (
          <>
            <DropZone
              onFiles={(f) => {
                F(f[0] || null);
                P(0);
                SS("idle");
              }}
              multiple={false}
            />
            {file && (
              <div className="row">
                {file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB{" "}
                <button onClick={send} disabled={sendState !== "idle"}>
                  {sendState === "sending"
                    ? "Sending…"
                    : sendState === "sent"
                      ? "Sent"
                      : "Send file"}
                </button>
              </div>
            )}
            <ProgressBar value={progress} />
            {received && <DownloadCard blob={received} name="received-file" />}
          </>
        )}
      </div>
    </ToolFrame>
  );
}
