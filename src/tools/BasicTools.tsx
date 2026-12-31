import { useState, useRef, useEffect } from "react";
import { PDFDocument } from "pdf-lib";
import QRCode from "qrcode";
import imageCompression from "browser-image-compression";
import heic2any from "heic2any";
import {
  DropZone,
  DownloadCard,
  ErrorBanner,
  ProgressBar,
  CopyButton,
  ToolFrame,
} from "../components/Shared";
import { tools } from "../lib/tools";
export function Pdf() {
  const [files, F] = useState<File[]>([]),
    [range, R] = useState("1-1"),
    [err, E] = useState(""),
    [out, O] = useState<Blob | null>(null),
    [busy, B] = useState(false);
  async function run(split: boolean) {
    if (!files.length) return;
    B(true);
    E("");
    O(null);
    try {
      const dst = await PDFDocument.create();
      for (const file of files) {
        const src = await PDFDocument.load(await file.arrayBuffer());
        const pages = split
          ? parseRange(range, src.getPageCount())
          : src.getPageIndices();
        if (split && !pages.length)
          throw new Error(
            `Enter page numbers from 1 to ${src.getPageCount()}, such as 1-3, 5.`,
          );
        for (const p of pages) {
          const [copied] = await dst.copyPages(src, [p]);
          dst.addPage(copied);
        }
      }
      if (!dst.getPageCount()) throw new Error("No pages were selected.");
      O(
        new Blob([new Uint8Array(await dst.save()).buffer as ArrayBuffer], {
          type: "application/pdf",
        }),
      );
    } catch (e) {
      E(e instanceof Error ? e.message : String(e));
    } finally {
      B(false);
    }
  }
  return (
    <ToolFrame
      title="PDF Merger & Splitter"
      description="Combine files or extract selected pages locally."
    >
      <DropZone
        accept="application/pdf,.pdf"
        onFiles={(f) => {
          F([...files, ...f]);
          O(null);
          E("");
        }}
      />
      <div className="stack">
        {files.map((f, i) => (
          <div className="row" key={`${f.name}${i}`}>
            {f.name}
            <button
              className="secondary"
              onClick={() => {
                F(files.filter((_, n) => n !== i));
                O(null);
              }}
            >
              Remove
            </button>
          </div>
        ))}
        <label>
          Page ranges for extraction
          <input
            value={range}
            onChange={(e) => R(e.target.value)}
            placeholder="1-3, 5"
          />
        </label>
        <div className="row">
          <button onClick={() => run(false)} disabled={!files.length || busy}>
            {busy ? "Working…" : "Merge PDFs"}
          </button>
          <button
            className="secondary"
            onClick={() => run(true)}
            disabled={!files.length || busy}
          >
            Extract pages
          </button>
        </div>
        {err && <ErrorBanner>{err}</ErrorBanner>}
        {out && <DownloadCard blob={out} name="privakit.pdf" />}
      </div>
    </ToolFrame>
  );
}
function parseRange(s: string, n: number) {
  if (!s.trim()) return [];
  const result: number[] = [];
  for (const part of s.split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match)
      throw new Error(
        `Invalid page range “${part.trim()}”. Use values such as 1-3, 5.`,
      );
    const start = Number(match[1]),
      end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > n)
      throw new Error(
        `Page range “${part.trim()}” is outside this PDF's 1-${n} pages.`,
      );
    for (let page = start; page <= end; page++) result.push(page - 1);
  }
  return result;
}
const exifNames: Record<number, string> = {
  0x0100: "Image width",
  0x0101: "Image height",
  0x010f: "Camera make",
  0x0110: "Camera model",
  0x0112: "Orientation",
  0x0131: "Software",
  0x0132: "Date modified",
  0x013b: "Artist",
  0x8298: "Copyright",
  0x829a: "Exposure time",
  0x829d: "F-number",
  0x8822: "Exposure program",
  0x8827: "ISO",
  0x9003: "Date taken",
  0x9004: "Date digitized",
  0x9101: "Components configuration",
  0x9201: "Shutter speed",
  0x9202: "Aperture",
  0x9203: "Brightness",
  0x9204: "Exposure bias",
  0x9205: "Maximum aperture",
  0x9207: "Metering mode",
  0x9208: "Light source",
  0x9209: "Flash",
  0x920a: "Focal length",
  0x927c: "Maker note",
  0x9286: "User comment",
  0xa000: "FlashPix version",
  0xa001: "Color space",
  0xa002: "Pixel width",
  0xa003: "Pixel height",
  0xa20e: "Focal plane X resolution",
  0xa20f: "Focal plane Y resolution",
  0xa217: "Sensing method",
  0xa300: "File source",
  0xa401: "Custom rendered",
  0xa402: "Exposure mode",
  0xa403: "White balance",
  0xa404: "Digital zoom",
  0xa405: "Focal length (35mm)",
  0xa406: "Scene capture type",
  0xa434: "Lens model",
  0xa435: "Lens serial number",
};
const gpsNames: Record<number, string> = {
  0: "GPS version",
  1: "GPS latitude reference",
  2: "GPS latitude",
  3: "GPS longitude reference",
  4: "GPS longitude",
  5: "GPS altitude reference",
  6: "GPS altitude",
  7: "GPS time",
  12: "GPS speed reference",
  13: "GPS speed",
  16: "GPS direction reference",
  17: "GPS direction",
  18: "GPS map datum",
  29: "GPS date",
};
function readExif(file: File): Promise<Record<string, unknown>> {
  return file.arrayBuffer().then((buffer) => {
    const bytes = new DataView(buffer);
    const result: Record<string, unknown> = {
      "File name": file.name,
      "MIME type": file.type || "unknown",
      "File size": `${file.size.toLocaleString()} bytes`,
    };
    const addTiff = (base: number, length: number) => {
      if (length < 8 || base + length > bytes.byteLength) return;
      const little = bytes.getUint16(base) === 0x4949;
      if (!little && bytes.getUint16(base) !== 0x4d4d) return;
      const u16 = (p: number) => bytes.getUint16(p, little);
      const u32 = (p: number) => bytes.getUint32(p, little);
      if (u16(base + 2) !== 42) return;
      const sizes: Record<number, number> = {
        1: 1,
        2: 1,
        3: 2,
        4: 4,
        5: 8,
        7: 1,
        9: 4,
        10: 8,
      };
      const readIfd = (
        offset: number,
        names: Record<number, string>,
        depth = 0,
      ) => {
        if (depth > 2 || offset + 2 > length) return;
        const at = base + offset;
        const count = Math.min(u16(at), 512);
        for (let i = 0; i < count; i++) {
          const entry = at + 2 + i * 12;
          if (entry + 12 > base + length) break;
          const tag = u16(entry),
            type = u16(entry + 2),
            n = u32(entry + 4),
            unit = sizes[type];
          if (!unit || n > 100000) continue;
          const dataAt = n * unit <= 4 ? entry + 8 : base + u32(entry + 8);
          if (dataAt < base || dataAt + n * unit > base + length) continue;
          let value: unknown;
          if (type === 2)
            value = new TextDecoder()
              .decode(new Uint8Array(buffer, dataAt, n))
              .replace(/\0+$/, "")
              .trim();
          else if (type === 5 || type === 10) {
            const vals = Array.from({ length: n }, (_, j) => {
              const p = dataAt + j * 8;
              const numerator = type === 5 ? u32(p) : bytes.getInt32(p, little);
              const denominator =
                type === 5 ? u32(p + 4) : bytes.getInt32(p + 4, little);
              return denominator ? numerator / denominator : null;
            });
            value = vals.length === 1 ? vals[0] : vals;
          } else {
            const vals = Array.from({ length: n }, (_, j) =>
              type === 3
                ? u16(dataAt + j * 2)
                : type === 9
                  ? bytes.getInt32(dataAt + j * 4, little)
                  : type === 1 || type === 7
                    ? bytes.getUint8(dataAt + j)
                    : u32(dataAt + j * 4),
            );
            value = type === 2 || vals.length !== 1 ? vals : vals[0];
          }
          const name =
            names[tag] || `EXIF tag 0x${tag.toString(16).padStart(4, "0")}`;
          result[name] = value;
          if (tag === 0x8769) readIfd(Number(value), exifNames, depth + 1);
          if (tag === 0x8825) readIfd(Number(value), gpsNames, depth + 1);
        }
      };
      readIfd(u32(base + 4), exifNames);
    };
    if (bytes.byteLength >= 4 && bytes.getUint16(0) === 0xffd8) {
      let offset = 2;
      const segments: Array<{ marker: string; bytes: number }> = [];
      while (offset + 4 < bytes.byteLength) {
        if (bytes.getUint8(offset) !== 0xff) break;
        const marker = bytes.getUint8(offset + 1);
        const size = bytes.getUint16(offset + 2);
        if (size < 2 || offset + 2 + size > bytes.byteLength) break;
        const markerName =
          marker === 0xe0
            ? "APP0 (JFIF)"
            : marker === 0xe1
              ? "APP1"
              : marker === 0xe2
                ? "APP2 (ICC profile)"
                : marker === 0xed
                  ? "APP13 (Photoshop/IPTC)"
                  : `0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}`;
        segments.push({ marker: markerName, bytes: size - 2 });
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3
        ) {
          result["Image height"] = bytes.getUint16(offset + 5);
          result["Image width"] = bytes.getUint16(offset + 7);
        }
        if (
          marker === 0xe1 &&
          size >= 8 &&
          bytes.getUint32(offset + 4) === 0x45786966
        )
          addTiff(offset + 10, size - 8);
        else if (marker === 0xe1 && size > 30) {
          const xmpHeader = new TextDecoder().decode(
            new Uint8Array(buffer, offset + 4, Math.min(size - 2, 32)),
          );
          if (xmpHeader.startsWith("http://ns.adobe.com/xap/1.0/"))
            result["XMP packet"] = new TextDecoder().decode(
              new Uint8Array(buffer, offset + 4, size - 2),
            );
        }
        offset += 2 + size;
        if (marker === 0xda) break;
      }
      result["JPEG metadata segments"] = segments;
      result["ICC profile"] = segments.some((segment) =>
        segment.marker.startsWith("APP2"),
      )
        ? "Present"
        : "Not present";
    } else if (bytes.byteLength >= 8 && bytes.getUint32(0) === 0x89504e47) {
      let offset = 8;
      while (offset + 12 <= bytes.byteLength) {
        const size = bytes.getUint32(offset),
          type = String.fromCharCode(
            bytes.getUint8(offset + 4),
            bytes.getUint8(offset + 5),
            bytes.getUint8(offset + 6),
            bytes.getUint8(offset + 7),
          );
        if (offset + 12 + size > bytes.byteLength) break;
        if (type === "IHDR" && size >= 8) {
          result["Image width"] = bytes.getUint32(offset + 8);
          result["Image height"] = bytes.getUint32(offset + 12);
        }
        if (type === "tEXt") {
          const data = new Uint8Array(buffer, offset + 8, size);
          const split = data.indexOf(0);
          if (split > 0)
            result[`PNG ${new TextDecoder().decode(data.slice(0, split))}`] =
              new TextDecoder().decode(data.slice(split + 1));
        }
        if (type === "eXIf") addTiff(offset + 8, size);
        offset += size + 12;
      }
    } else if (
      bytes.byteLength >= 12 &&
      String.fromCharCode(
        bytes.getUint8(0),
        bytes.getUint8(1),
        bytes.getUint8(2),
        bytes.getUint8(3),
      ) === "RIFF"
    ) {
      let offset = 12;
      while (offset + 8 <= bytes.byteLength) {
        const type = String.fromCharCode(
          bytes.getUint8(offset),
          bytes.getUint8(offset + 1),
          bytes.getUint8(offset + 2),
          bytes.getUint8(offset + 3),
        );
        const size = bytes.getUint32(offset + 4, true);
        if (offset + 8 + size > bytes.byteLength) break;
        if (type === "EXIF") {
          const hasHeader =
            size >= 6 && bytes.getUint32(offset + 8) === 0x45786966;
          addTiff(offset + 8 + (hasHeader ? 6 : 0), size - (hasHeader ? 6 : 0));
        }
        offset += 8 + size + (size % 2);
      }
    }
    const gpsCoordinate = (value: unknown, reference: unknown) => {
      if (!Array.isArray(value) || value.length < 3) return null;
      const decimal =
        Number(value[0]) + Number(value[1]) / 60 + Number(value[2]) / 3600;
      return reference === "S" || reference === "W" ? -decimal : decimal;
    };
    const latitude = gpsCoordinate(
      result["GPS latitude"],
      result["GPS latitude reference"],
    );
    const longitude = gpsCoordinate(
      result["GPS longitude"],
      result["GPS longitude reference"],
    );
    if (latitude !== null && longitude !== null)
      result["GPS coordinates (decimal)"] =
        `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
    if (
      !Object.keys(result).some(
        (key) => key.startsWith("GPS ") && key !== "GPS location",
      )
    )
      result["GPS location"] = "No GPS tags found";
    if (!Object.keys(result).some((key) => key.startsWith("Camera ")))
      result["EXIF data"] = "No readable EXIF metadata found for this file.";
    return result;
  });
}

export function ImageTool({
  convert = false,
  metadata = false,
}: {
  convert?: boolean;
  metadata?: boolean;
}) {
  const [file, S] = useState<File | null>(null),
    [quality, Q] = useState(82),
    [width, W] = useState(1600),
    [out, O] = useState<Blob | null>(null),
    [fmt, F] = useState("image/webp"),
    [info, I] = useState(""),
    [busy, B] = useState(false),
    [err, E] = useState("");
  async function inspect() {
    if (!file) return;
    try {
      I(JSON.stringify(await readExif(file), null, 2));
    } catch (e) {
      E(e instanceof Error ? e.message : String(e));
    }
  }
  async function process() {
    if (!file) return;
    B(true);
    E("");
    O(null);
    try {
      if (!Number.isFinite(width) || width < 1)
        throw new Error("Maximum width must be at least 1 pixel.");
      let image = file;
      if (/\.hei[cf]$/i.test(file.name) || /image\/hei[cf]/i.test(file.type)) {
        const converted = await heic2any({ blob: file, toType: "image/png" });
        const blob = Array.isArray(converted) ? converted[0] : converted;
        image = new File(
          [new Uint8Array(await blob.arrayBuffer())],
          file.name.replace(/\.hei[cf]$/i, ".png"),
          { type: "image/png" },
        );
      }
      const compressed = await imageCompression(image, {
        maxWidthOrHeight: width,
        maxSizeMB: Infinity,
        useWebWorker: false,
        fileType: fmt,
        initialQuality: quality / 100,
      });
      O(compressed);
    } catch (e) {
      E(e instanceof Error ? e.message : String(e));
    } finally {
      B(false);
    }
  }
  const extension = fmt === "image/jpeg" ? "jpg" : fmt.split("/")[1];
  return (
    <ToolFrame
      title={
        metadata
          ? "EXIF / Metadata Stripper"
          : convert
            ? "Image Format Converter"
            : "Image Compressor & Resizer"
      }
      description="Inspect embedded metadata, including camera details and GPS when present. Export a cleaned copy locally."
    >
      <DropZone
        accept="image/*,.heic,.heif"
        multiple={false}
        onFiles={(f) => {
          S(f[0] || null);
          O(null);
          I("");
          E("");
        }}
      />
      {file && (
        <div className="stack">
          <div className="row">
            {file.name}
            <span>{(file.size / 1024).toFixed(1)} KB</span>
          </div>
          {metadata && (
            <button className="secondary" onClick={inspect}>
              Inspect all available metadata
            </button>
          )}
          {info && <pre className="metadata-json">{info}</pre>}
          <label>
            Output format
            <select
              value={fmt}
              onChange={(e) => {
                F(e.target.value);
                O(null);
              }}
            >
              <option value="image/webp">WebP</option>
              <option value="image/jpeg">JPG</option>
              <option value="image/png">PNG</option>
            </select>
          </label>
          <label>
            Max width (pixels)
            <input
              type="number"
              min="1"
              value={width}
              onChange={(e) => W(+e.target.value)}
            />
          </label>
          <label>
            Quality: {quality}%
            <input
              type="range"
              min="10"
              max="100"
              value={quality}
              onChange={(e) => Q(+e.target.value)}
            />
          </label>
          <button disabled={busy} onClick={process}>
            {busy
              ? "Processing…"
              : metadata
                ? "Sanitize & export"
                : convert
                  ? "Convert image"
                  : "Compress image"}
          </button>
          {err && <ErrorBanner>{err}</ErrorBanner>}
          {out && (
            <>
              <p>
                {(file.size / 1024).toFixed(1)} KB →{" "}
                {(out.size / 1024).toFixed(1)} KB · Export is re-encoded to
                remove embedded metadata.
              </p>
              <DownloadCard blob={out} name={`privakit.${extension}`} />
            </>
          )}
        </div>
      )}
    </ToolFrame>
  );
}
export function QR() {
  const [text, T] = useState("https://"),
    [img, I] = useState("");
  async function make() {
    I(await QRCode.toDataURL(text, { width: 480, margin: 2 }));
  }
  return (
    <ToolFrame
      title="QR Generator & Scanner"
      description="Generate QR codes locally. Scan uploaded codes with your camera or image."
    >
      <div className="stack">
        <label>
          Text or URL
          <input value={text} onChange={(e) => T(e.target.value)} />
        </label>
        <button onClick={make}>Generate QR</button>
        {img && (
          <>
            <img className="qr" src={img} />
            <a className="download" href={img} download="qr.png">
              Download PNG ↓
            </a>
          </>
        )}
        <QRScan />
      </div>
    </ToolFrame>
  );
}
function QRScan() {
  const [res, R] = useState("");
  async function scan(files: File[]) {
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const reader = new Html5Qrcode("qr-scan");
      R(await reader.scanFile(files[0], true));
    } catch (e) {
      R(String(e));
    }
  }
  return (
    <>
      <div id="qr-scan" />
      <DropZone accept="image/*" multiple={false} onFiles={scan} />
      {res && (
        <div className="row">
          {res}
          <CopyButton value={res} />
        </div>
      )}
      <button
        className="secondary"
        onClick={async () => {
          try {
            const { Html5Qrcode } = await import("html5-qrcode");
            const q = new Html5Qrcode("qr-scan");
            await q.start(
              { facingMode: "environment" },
              { fps: 10, qrbox: 240 },
              (x) => R(x),
              () => {},
            );
          } catch (e) {
            R(String(e));
          }
        }}
      >
        Scan with camera
      </button>
    </>
  );
}
export function Background() {
  const [f, F] = useState<File | null>(null),
    [out, O] = useState<Blob | null>(null),
    [busy, B] = useState(false),
    [err, E] = useState("");
  async function go() {
    if (!f) return;
    B(true);
    E("");
    try {
      const m = await import("@imgly/background-removal");
      const origin = import.meta.env.DEV
        ? "http://localhost:8787"
        : window.location.origin;
      const publicPath = new URL("/assets/background-removal/", origin).href;
      O(
        await m.removeBackground(f, {
          publicPath,
          fetchArgs: { mode: "cors", credentials: "omit" },
        }),
      );
    } catch (e) {
      E(String(e));
    } finally {
      B(false);
    }
  }
  return (
    <ToolFrame
      title="Background Remover"
      description="AI background removal runs in your browser after its model loads."
    >
      <DropZone
        accept="image/*"
        multiple={false}
        onFiles={(x) => F(x[0] || null)}
      />
      {f && (
        <button onClick={go} disabled={busy}>
          {busy ? "Loading local AI…" : "Remove background"}
        </button>
      )}
      {err && <ErrorBanner>{err}</ErrorBanner>}
      {out && (
        <>
          <img className="preview" src={URL.createObjectURL(out)} />
          <DownloadCard blob={out} name="background-removed.png" />
        </>
      )}
    </ToolFrame>
  );
}
export function Recorder() {
  const [mode, M] = useState("screen"),
    [rec, R] = useState<MediaRecorder | null>(null),
    [state, S] = useState("idle"),
    [blob, B] = useState<Blob | null>(null),
    [time, T] = useState(0);
  useEffect(() => {
    if (state !== "recording") return;
    const id = setInterval(() => T((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [state]);
  async function start() {
    try {
      const stream =
        mode === "mic"
          ? await navigator.mediaDevices.getUserMedia({ audio: true })
          : await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
      const r = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        B(new Blob(chunks, { type: r.mimeType || "video/webm" }));
        stream.getTracks().forEach((t) => t.stop());
      };
      r.start();
      R(r);
      S("recording");
    } catch (e) {
      alert(String(e));
    }
  }
  return (
    <ToolFrame
      title="Screen & Voice Recorder"
      description="Capture screen, tab, system audio or microphone locally."
    >
      <div className="stack">
        <select value={mode} onChange={(e) => M(e.target.value)}>
          <option value="screen">Screen / tab</option>
          <option value="mic">Microphone</option>
        </select>
        <div>
          Recording time: {Math.floor(time / 60)}:
          {String(time % 60).padStart(2, "0")}
        </div>
        {state === "idle" ? (
          <button onClick={start}>Start recording</button>
        ) : (
          <div className="row">
            <button
              onClick={() => {
                rec?.pause();
                S("paused");
              }}
            >
              Pause
            </button>
            <button
              className="secondary"
              onClick={() => {
                rec?.resume();
                S("recording");
              }}
            >
              Resume
            </button>
            <button
              className="secondary"
              onClick={() => {
                rec?.stop();
                S("idle");
              }}
            >
              Stop
            </button>
          </div>
        )}
        {blob && (
          <>
            <video controls src={URL.createObjectURL(blob)} />
            <DownloadCard blob={blob} name="recording.webm" />
          </>
        )}
      </div>
    </ToolFrame>
  );
}
export function Ffmpeg({ audio = false }: { audio?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState("");

  async function run() {
    if (!file) return;
    if (
      !audio &&
      (!Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        end <= start ||
        end > duration)
    ) {
      setErr(
        `Enter a valid range between 0 and ${duration.toFixed(1)} seconds.`,
      );
      return;
    }
    setBusy(true);
    setErr("");
    setOut(null);
    try {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const { fetchFile, toBlobURL } = await import("@ffmpeg/util");
      const ff = new FFmpeg();
      ff.on("progress", ({ progress }) => setProgress(progress * 100));
      const base = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm";
      const [coreURL, wasmURL] = await Promise.all([
        toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
        toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
      ]);
      await ff.load({ coreURL, wasmURL });
      await ff.writeFile("input", await fetchFile(file));
      let args: string[];
      let ext: string;
      if (audio) {
        ext = "mp3";
        args = ["-i", "input", "-vn", "-b:a", "192k", "output.mp3"];
      } else {
        ext = "mp4";
        args = [
          "-ss",
          String(start),
          "-i",
          "input",
          "-t",
          String(end - start),
          "-vf",
          "scale=-2:720",
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          "28",
          "-c:a",
          "aac",
          "output.mp4",
        ];
      }
      await ff.exec(args);
      const data = await ff.readFile(`output.${ext}`);
      const bytes =
        typeof data === "string" ? new TextEncoder().encode(data) : data;
      setOut(
        new Blob([new Uint8Array(bytes).buffer as ArrayBuffer], {
          type: audio ? "audio/mpeg" : "video/mp4",
        }),
      );
      await ff.terminate();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ToolFrame
      title={audio ? "Video to Audio Extractor" : "Video Compressor & Trimmer"}
      description="FFmpeg WebAssembly runs entirely in your browser; large videos need substantial memory."
    >
      <DropZone
        accept="video/*"
        multiple={false}
        onFiles={(files) => {
          const selected = files[0] || null;
          setFile(selected);
          setOut(null);
          setErr("");
          setStart(0);
          setEnd(0);
          setDuration(0);
          if (selected) {
            const video = document.createElement("video");
            video.preload = "metadata";
            video.onloadedmetadata = () => {
              setDuration(video.duration);
              setEnd(video.duration);
              URL.revokeObjectURL(video.src);
            };
            video.src = URL.createObjectURL(selected);
          }
        }}
      />
      {file && (
        <p>
          {file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB
        </p>
      )}
      {file && !audio && (
        <div className="stack">
          <div className="row">
            <label>
              Start (seconds)
              <input
                type="number"
                min="0"
                max={duration}
                step="0.1"
                value={start}
                onChange={(e) => setStart(Number(e.target.value))}
              />
            </label>
            <label>
              End (seconds)
              {duration > 0 && <small> of {duration.toFixed(1)}</small>}
              <input
                type="number"
                min="0"
                max={duration}
                step="0.1"
                value={end}
                onChange={(e) => setEnd(Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      )}
      {file && (
        <button disabled={busy || (!audio && !duration)} onClick={run}>
          {busy
            ? "Loading FFmpeg…"
            : audio
              ? "Extract audio"
              : "Trim & compress video"}
        </button>
      )}
      {busy && <ProgressBar value={progress} />}
      {err && <ErrorBanner>{err}</ErrorBanner>}
      {out && (
        <DownloadCard
          blob={out}
          name={audio ? "audio.mp3" : "trimmed-video.mp4"}
        />
      )}
    </ToolFrame>
  );
}
export function AudioCut() {
  const [f, F] = useState<File | null>(null),
    [audio, A] = useState<HTMLAudioElement | null>(null),
    [start, S] = useState(0),
    [end, E] = useState(0),
    [out, O] = useState<Blob | null>(null);
  async function cut() {
    if (!f) return;
    const ctx = new AudioContext(),
      buf = await ctx.decodeAudioData(await f.arrayBuffer()),
      a = Math.floor(start * buf.sampleRate),
      b = Math.min(buf.length, Math.floor(end * buf.sampleRate)),
      ch = buf.numberOfChannels,
      view = new DataView(new ArrayBuffer(44 + (b - a) * ch * 2));
    function str(o: number, s: string) {
      for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
    }
    str(0, "RIFF");
    view.setUint32(4, view.byteLength - 8, true);
    str(8, "WAVE");
    str(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, ch, true);
    view.setUint32(24, buf.sampleRate, true);
    view.setUint32(28, buf.sampleRate * ch * 2, true);
    view.setUint16(32, ch * 2, true);
    view.setUint16(34, 16, true);
    str(36, "data");
    view.setUint32(40, view.byteLength - 44, true);
    let o = 44;
    for (let i = a; i < b; i++)
      for (let c = 0; c < ch; c++) {
        const s = Math.max(-1, Math.min(1, buf.getChannelData(c)[i]));
        view.setInt16(o, s < 0 ? s * 32768 : s * 32767, true);
        o += 2;
      }
    O(new Blob([view], { type: "audio/wav" }));
    await ctx.close();
  }
  return (
    <ToolFrame
      title="Audio Cutter & Ringtone Maker"
      description="Select a segment and export it as WAV."
    >
      <DropZone
        accept="audio/*"
        multiple={false}
        onFiles={(x) => {
          F(x[0] || null);
          const au = new Audio(URL.createObjectURL(x[0]));
          au.onloadedmetadata = () => E(au.duration);
          A(au);
        }}
      />
      {audio && (
        <div className="stack">
          <audio controls src={audio.src} />
          <label>
            Start seconds
            <input
              type="number"
              value={start}
              onChange={(e) => S(+e.target.value)}
            />
          </label>
          <label>
            End seconds
            <input
              type="number"
              value={end}
              onChange={(e) => E(+e.target.value)}
            />
          </label>
          <button onClick={cut}>Export WAV</button>
          {out && <DownloadCard blob={out} name="clip.wav" />}
        </div>
      )}
    </ToolFrame>
  );
}
