// Decorative: the name of the dish or place is always next to it.
export function Photo({ src, eager }: { src?: string; eager?: boolean }) {
  // the files are already small webp, so next/image isn't needed
  return src ? <img className="photo" src={src} alt="" loading={eager ? "eager" : "lazy"} /> : <span className="photo" />;
}
