export type Tool = {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
};
export const tools: Tool[] = [
  {
    id: "transfer",
    title: "P2P File Transfer",
    description: "Send files directly between devices with a pairing code.",
    category: "Share",
    icon: "⇄",
  },
  {
    id: "text-share",
    title: "Live Text Share",
    description: "Sync notes, links and code between devices.",
    category: "Share",
    icon: "⌘",
  },
  {
    id: "pdf",
    title: "PDF Merger & Splitter",
    description: "Combine PDFs or extract selected pages.",
    category: "Documents",
    icon: "▤",
  },
  {
    id: "compress",
    title: "Image Compressor",
    description: "Resize and compress images in your browser.",
    category: "Images",
    icon: "◉",
  },
  {
    id: "convert",
    title: "Image Converter",
    description: "Convert JPG, PNG, WebP and HEIC images.",
    category: "Images",
    icon: "⇱",
  },
  {
    id: "qr",
    title: "QR Generator & Scanner",
    description: "Create QR codes or scan them locally.",
    category: "Share",
    icon: "▦",
  },
  {
    id: "video-audio",
    title: "Video to Audio",
    description: "Extract MP3 or WAV audio from video.",
    category: "Media",
    icon: "♫",
  },
  {
    id: "video",
    title: "Video Compressor & Trimmer",
    description: "Trim and compress videos locally.",
    category: "Media",
    icon: "▶",
  },
  {
    id: "background",
    title: "Background Remover",
    description: "Remove image backgrounds with local AI.",
    category: "Images",
    icon: "✧",
  },
  {
    id: "audio",
    title: "Audio Cutter",
    description: "Cut an audio clip and export WAV.",
    category: "Media",
    icon: "◖",
  },
  {
    id: "recorder",
    title: "Screen & Voice Recorder",
    description: "Record your screen or microphone.",
    category: "Media",
    icon: "⏺",
  },
  {
    id: "metadata",
    title: "Metadata Stripper",
    description: "Inspect and remove image metadata.",
    category: "Privacy",
    icon: "⌫",
  },
];
