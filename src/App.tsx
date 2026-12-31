import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Search, Sun, Moon, ShieldCheck, Menu } from "lucide-react";
import { tools } from "./lib/tools";
const Basic = {
  Pdf: lazy(() =>
    import("./tools/BasicTools").then((m) => ({ default: m.Pdf })),
  ),
  ImageTool: lazy(() =>
    import("./tools/BasicTools").then((m) => ({ default: m.ImageTool })),
  ),
  QR: lazy(() => import("./tools/BasicTools").then((m) => ({ default: m.QR }))),
  Background: lazy(() =>
    import("./tools/BasicTools").then((m) => ({ default: m.Background })),
  ),
  Recorder: lazy(() =>
    import("./tools/BasicTools").then((m) => ({ default: m.Recorder })),
  ),
  Ffmpeg: lazy(() =>
    import("./tools/BasicTools").then((m) => ({ default: m.Ffmpeg })),
  ),
  AudioCut: lazy(() =>
    import("./tools/BasicTools").then((m) => ({ default: m.AudioCut })),
  ),
};
function Loading() {
  return <div className="loading">Loading tool…</div>;
}
function App() {
  const [query, Q] = useState(""),
    [dark, D] = useState(true),
    [menu, M] = useState(false),
    loc = useLocation();
  const id = loc.pathname.slice(1);
  const shown = useMemo(
    () =>
      tools.filter((t) =>
        `${t.title} ${t.description} ${t.category}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [query],
  );
  function content() {
    switch (id) {
      case "pdf":
        return <Basic.Pdf />;
      case "compress":
        return <Basic.ImageTool />;
      case "convert":
        return <Basic.ImageTool convert />;
      case "metadata":
        return <Basic.ImageTool metadata />;
      case "qr":
        return <Basic.QR />;
      case "background":
        return <Basic.Background />;
      case "recorder":
        return <Basic.Recorder />;
      case "video":
        return <Basic.Ffmpeg />;
      case "video-audio":
        return <Basic.Ffmpeg audio />;
      case "audio":
        return <Basic.AudioCut />;
      case "transfer":
      case "text-share":
        return <P2P text={id === "text-share"} />;
      default:
        return null;
    }
  }
  return (
    <div className={dark ? "app dark" : "app"}>
      <aside className={menu ? "sidebar open" : "sidebar"}>
        <Link to="/" className="brand">
          <span className="brandmark">p</span> privakit
        </Link>
        <div className="privacy-mini">
          <ShieldCheck size={14} /> Private by design
        </div>
        <div className="side-label">WORKSPACE</div>
        <Link to="/" className="navitem">
          ⌂ <span>All tools</span>
        </Link>
        <div className="side-label">CATEGORIES</div>
        {[...new Set(tools.map((t) => t.category))].map((c) => (
          <button className="navitem" onClick={() => Q(c)} key={c}>
            ◇ <span>{c}</span>
          </button>
        ))}
        <div className="sidebar-foot">
          Everything runs locally in your browser.
        </div>
      </aside>
      <main>
        <header>
          <button className="iconbtn mobile" onClick={() => M(!menu)}>
            <Menu />
          </button>
          <div className="crumb">
            Your workspace <span>/</span>{" "}
            {id ? tools.find((t) => t.id === id)?.title : "All tools"}
          </div>
          <button className="iconbtn" onClick={() => D(!dark)}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <div className="avatar">P</div>
        </header>
        <div className="content">
          {id ? (
            <Suspense fallback={<Loading />}>
              {content() || <Home shown={shown} query={query} setQuery={Q} />}
            </Suspense>
          ) : (
            <Home shown={shown} query={query} setQuery={Q} />
          )}
        </div>
        <footer>
          <ShieldCheck size={15} /> Your files are processed on this device.{" "}
          <span>Privakit · A quieter, safer web</span>
        </footer>
      </main>
    </div>
  );
}
function Home({
  shown,
  query,
  setQuery,
}: {
  shown: typeof tools;
  query: string;
  setQuery: (s: string) => void;
}) {
  return (
    <>
      <div className="hero">
        <div className="eyebrow">
          <span /> YOUR PRIVATE WORKSPACE
        </div>
        <h1>
          Useful tools.
          <br />
          <em>Nothing uploaded.</em>
        </h1>
        <p>
          Every tool works right here in your browser. Your files stay yours.
        </p>
        <div className="search">
          <Search size={18} />
          <input
            placeholder={`Search ${tools.length} tools…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>⌘ K</kbd>
        </div>
      </div>
      <div className="section-head">
        <div>
          <div className="eyebrow">THE TOOLKIT</div>
          <h2>Everything you need</h2>
        </div>
        <span>{shown.length} tools</span>
      </div>
      <div className="grid">
        {shown.map((t) => (
          <Link to={`/${t.id}`} key={t.id} className="toolcard">
            <div className="cardtop">
              <span className="toolicon">{t.icon}</span>
              <span className="category">{t.category}</span>
            </div>
            <h3>{t.title}</h3>
            <p>{t.description}</p>
            <span className="open-arrow">↗</span>
          </Link>
        ))}
      </div>
    </>
  );
}
function P2P({ text }: { text: boolean }) {
  return (
    <Suspense fallback={<Loading />}>
      <P2PBody text={text} />
    </Suspense>
  );
}
const P2PBody = lazy(() =>
  import("./tools/P2P").then((m) => ({ default: m.P2P })),
);
export default App;
