import Link from "next/link";

export type NewsItem = { text: string; tone: "bad" | "warn" | "ok" | "mute"; href?: string };

/** One fixed line of important numbers; scrolls sideways when it does not fit. */
export default function NewsStrip({ items }: { items: NewsItem[] }) {
  return (
    <div className="newsbar">
      {items.map((x, i) => {
        const cls = `chip ${x.tone}`;
        return x.href
          ? <Link key={i} href={x.href} className={cls}>{x.text}</Link>
          : <span key={i} className={cls}>{x.text}</span>;
      })}
    </div>
  );
}
